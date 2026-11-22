
"use strict";

/**
 * SmartAgri AI Farming Assistant
 *
 * Text chat: Groq through the SmartAgri backend
 * Image assessment: SmartAgri disease API
 * Conversation storage: MySQL through the SmartAgri backend
 *
 * Features:
 * - Persistent farmer conversations
 * - Conversation history and switching
 * - New conversations
 * - Persistent image assessments
 * - Authenticated image retrieval
 */

document.addEventListener("DOMContentLoaded", () => {

    if (document.getElementById("smartAgriAssistant")) {
        return;
    }

    const API_URL = "http://localhost:5000/api";

    const MAX_QUESTION_LENGTH = 1500;
    const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    const REQUEST_TIMEOUT = 90000;
    const MAX_HISTORY_MESSAGES = 12;

    const ALLOWED_IMAGE_TYPES = new Set([
        "image/jpeg",
        "image/png",
        "image/webp"
    ]);

    let isSending = false;
    let isLoadingHistory = false;

    let conversationId = null;
    let conversationHistory = [];
    let selectedImage = null;
    let selectedImageUrl = null;

    let conversationList = [];

    // -----------------------------------------
    // AUTHENTICATION
    // -----------------------------------------

    function getToken() {
        return (
            localStorage.getItem("smartAgriToken") ||
            localStorage.getItem("token")
        );
    }

    function getAuthHeaders() {
        const token = getToken();

        if (!token) {
            throw new Error(
                "Your login session could not be found. Please sign in again."
            );
        }

        return {
            Authorization: `Bearer ${token}`
        };
    }

    // -----------------------------------------
    // CREATE ASSISTANT INTERFACE
    // -----------------------------------------

    const assistant = document.createElement("div");

    assistant.id = "smartAgriAssistant";
    assistant.className = "smartagri-assistant";

    assistant.innerHTML = `
        <button
            type="button"
            class="ai-assistant-launcher"
            id="aiAssistantLauncher"
            aria-label="Open SmartAgri chat"
            aria-expanded="false"
            aria-controls="aiAssistantPanel"
        >
            <svg viewBox="0 0 24 24"
                width="28"
                height="28"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true">
                <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8
                    8.5 8.5 0 0 1-7.6 4.7
                    8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7
                    a8.4 8.4 0 0 1-.9-3.8
                    8.5 8.5 0 0 1 4.7-7.6
                    8.4 8.4 0 0 1 3.8-.9h.5
                    a8.5 8.5 0 0 1 8 8v.5Z"/>
            </svg>
            <span class="ai-launcher-badge" id="aiLauncherBadge"></span>
        </button>

        <section
            class="ai-assistant-panel"
            id="aiAssistantPanel"
            role="dialog"
            aria-label="SmartAgri Assistant chat"
            aria-modal="false"
            hidden
        >

            <header class="ai-assistant-header">

                <div class="ai-assistant-header-info">

                    <div class="ai-assistant-avatar">
                        <svg viewBox="0 0 24 24"
                            width="25"
                            height="25"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                            stroke-linecap="round"
                            stroke-linejoin="round">
                            <path d="M12 22v-5"/>
                            <path d="M9 8V2"/>
                            <path d="M15 8V2"/>
                            <path d="M5 8h14"/>
                            <path d="M5 8a7 7 0 0 0 14 0"/>
                            <path d="M12 17a5 5 0 0 1-5-5"/>
                        </svg>
                    </div>

                    <div class="ai-assistant-title">
                        <h3>SmartAgri Assistant</h3>
                        <p>
                            <span class="ai-online-indicator"></span>
                            Online
                        </p>
                    </div>

                </div>

                <div class="ai-assistant-header-actions">

                    <button
                        type="button"
                        class="ai-assistant-history-button"
                        id="aiAssistantHistoryButton"
                        title="View previous conversations"
                        aria-label="Conversation history"
                        aria-expanded="false"
                    >
                        <svg viewBox="0 0 24 24"
                            width="18"
                            height="18"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round">
                            <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                            <path d="M3 3v5h5"/>
                            <path d="M12 7v5l4 2"/>
                        </svg>
                        <span>History</span>
                    </button>

                    <button
                        type="button"
                        class="ai-assistant-new-chat"
                        id="aiAssistantNewChat"
                        title="Start a new conversation"
                        aria-label="New chat"
                    >
                        <svg viewBox="0 0 24 24"
                            width="19"
                            height="19"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round">
                            <path d="M12 5v14"/>
                            <path d="M5 12h14"/>
                        </svg>
                        <span>New</span>
                    </button>

                    <button
                        type="button"
                        class="ai-assistant-close"
                        id="aiAssistantClose"
                        aria-label="Close chat"
                        title="Close"
                    >
                        ×
                    </button>

                </div>

            </header>

            <div class="ai-assistant-chat-body">

                <div
                    class="ai-assistant-history-panel"
                    id="aiAssistantHistoryPanel"
                    hidden
                >
                    <div class="ai-history-heading">
                        <strong>Your conversations</strong>
                        <button
                            type="button"
                            id="aiAssistantHistoryClose"
                            aria-label="Close conversation history"
                        >×</button>
                    </div>

                    <div
                        class="ai-history-list"
                        id="aiAssistantHistoryList"
                    ></div>
                </div>

                <div class="ai-assistant-chat-notice">
                    Messages with SmartAgri AI are AI-generated.
                    Verify important farming recommendations with
                    a qualified agricultural officer.
                </div>

                <div
                    class="ai-assistant-messages"
                    id="aiAssistantMessages"
                    aria-live="polite"
                    aria-relevant="additions"
                ></div>

                <div
                    class="ai-assistant-quick-prompts"
                    id="aiAssistantQuickPrompts"
                >
                    <button
                        type="button"
                        data-question="Summarize my registered farms and crops."
                    >
                        My farms
                    </button>

                    <button
                        type="button"
                        data-question="How can I improve the health of my registered crops?"
                    >
                        Crop health
                    </button>

                    <button
                        type="button"
                        data-question="What should I monitor on my farms this week?"
                    >
                        Farm advice
                    </button>
                </div>

            </div>

            <div
                class="ai-attachment-preview"
                id="aiAttachmentPreview"
                hidden
            >
                <div class="ai-attachment-image-wrapper">
                    <img
                        id="aiAttachmentImage"
                        src=""
                        alt="Selected plant photograph"
                    >
                </div>

                <div class="ai-attachment-details">

                    <strong id="aiAttachmentFileName">
                        Selected photograph
                    </strong>

                    <span id="aiAttachmentFileSize"></span>

                    <label for="aiAttachmentCropName">
                        Crop name (optional)
                    </label>

                    <input
                        type="text"
                        id="aiAttachmentCropName"
                        maxlength="100"
                        placeholder="e.g. Maize, beans, tomato"
                    >

                </div>

                <button
                    type="button"
                    class="ai-attachment-remove"
                    id="aiAttachmentRemove"
                    aria-label="Remove selected photograph"
                    title="Remove photograph"
                >
                    ×
                </button>
            </div>

            <form
                class="ai-assistant-form"
                id="aiAssistantForm"
            >

                <input
                    type="file"
                    id="aiAssistantFileInput"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                >

                <button
                    type="button"
                    class="ai-assistant-attach"
                    id="aiAssistantAttach"
                    aria-label="Attach plant photograph"
                    title="Attach a plant photograph"
                >
                    <svg viewBox="0 0 24 24"
                        width="22"
                        height="22"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true">
                        <path d="m21.44 11.05-9.19 9.19a6
                            6 0 0 1-8.49-8.49l9.19-9.19a4
                            4 0 0 1 5.66 5.66l-9.2
                            9.19a2 2 0 0 1-2.82-2.83l8.48-8.48"/>
                    </svg>
                </button>

                <textarea
                    id="aiAssistantInput"
                    placeholder="Type a message..."
                    rows="1"
                    maxlength="1500"
                    aria-label="Type a message"
                ></textarea>

                <button
                    type="submit"
                    id="aiAssistantSend"
                    aria-label="Send message"
                    title="Send message"
                >
                    <svg viewBox="0 0 24 24"
                        width="21"
                        height="21"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round">
                        <path d="m22 2-7 20-4-9-9-4Z"/>
                        <path d="M22 2 11 13"/>
                    </svg>
                </button>

            </form>

            <footer class="ai-assistant-footer">
                SmartAgri AI
            </footer>

        </section>
    `;

    document.body.appendChild(assistant);

    // -----------------------------------------
    // HISTORY PANEL STYLES
    // -----------------------------------------

    const historyStyles = document.createElement("style");

    historyStyles.textContent = `
        .ai-assistant-history-button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            border: 0;
            background: transparent;
            color: inherit;
            cursor: pointer;
            font: inherit;
            padding: 7px;
            border-radius: 8px;
        }

        .ai-assistant-history-button:hover {
            background: rgba(255,255,255,.12);
        }

        .ai-assistant-history-panel {
            position: absolute;
            z-index: 20;
            inset: 0;
            background: var(--ai-history-background, #fff);
            color: var(--ai-history-text, #24352b);
            display: flex;
            flex-direction: column;
            min-height: 0;
            border-radius: inherit;
        }

        .ai-assistant-history-panel[hidden] {
            display: none;
        }

        .ai-history-heading {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 15px 17px;
            border-bottom: 1px solid rgba(0,0,0,.08);
        }

        .ai-history-heading button {
            border: 0;
            background: transparent;
            font-size: 24px;
            cursor: pointer;
            color: inherit;
        }

        .ai-history-list {
            overflow-y: auto;
            padding: 9px;
        }

        .ai-history-item {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 11px;
            margin-bottom: 6px;
            border: 1px solid rgba(0,0,0,.07);
            border-radius: 9px;
            background: transparent;
            color: inherit;
            text-align: left;
            cursor: pointer;
        }

        .ai-history-item:hover,
        .ai-history-item.active {
            background: rgba(42,130,75,.09);
            border-color: rgba(42,130,75,.25);
        }

        .ai-history-item-content {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 5px;
        }

        .ai-history-item-title {
            font-size: 13px;
            font-weight: 600;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .ai-history-item-date {
            font-size: 11px;
            opacity: .7;
        }

        .ai-history-empty {
            padding: 20px 12px;
            text-align: center;
            font-size: 13px;
            opacity: .7;
        }

        .ai-history-loading {
            padding: 18px 12px;
            text-align: center;
            font-size: 13px;
            opacity: .7;
        }

        .ai-message-image-wrapper {
            margin-bottom: 7px;
        }

        .ai-message-image-wrapper img {
            display: block;
            max-width: 100%;
            max-height: 220px;
            object-fit: contain;
            border-radius: 8px;
        }
    `;

    document.head.appendChild(historyStyles);

    // -----------------------------------------
    // ELEMENT REFERENCES
    // -----------------------------------------

    const launcher = document.getElementById("aiAssistantLauncher");
    const panel = document.getElementById("aiAssistantPanel");
    const closeButton = document.getElementById("aiAssistantClose");
    const newChatButton = document.getElementById("aiAssistantNewChat");

    const historyButton = document.getElementById(
        "aiAssistantHistoryButton"
    );

    const historyPanel = document.getElementById(
        "aiAssistantHistoryPanel"
    );

    const historyClose = document.getElementById(
        "aiAssistantHistoryClose"
    );

    const historyList = document.getElementById(
        "aiAssistantHistoryList"
    );

    const messages = document.getElementById("aiAssistantMessages");
    const quickPrompts = document.getElementById("aiAssistantQuickPrompts");

    const form = document.getElementById("aiAssistantForm");
    const input = document.getElementById("aiAssistantInput");
    const sendButton = document.getElementById("aiAssistantSend");

    const attachButton = document.getElementById("aiAssistantAttach");
    const fileInput = document.getElementById("aiAssistantFileInput");

    const attachmentPreview = document.getElementById("aiAttachmentPreview");
    const attachmentImage = document.getElementById("aiAttachmentImage");
    const attachmentFileName = document.getElementById("aiAttachmentFileName");
    const attachmentFileSize = document.getElementById("aiAttachmentFileSize");
    const attachmentCropName = document.getElementById("aiAttachmentCropName");
    const attachmentRemove = document.getElementById("aiAttachmentRemove");

    // -----------------------------------------
    // GENERAL HELPERS
    // -----------------------------------------

    function getMessageTime(value) {
        const date = value ? new Date(value) : new Date();

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        return new Intl.DateTimeFormat([], {
            hour: "2-digit",
            minute: "2-digit"
        }).format(date);
    }

    function getConversationDate(value) {
        if (!value) {
            return "";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        return new Intl.DateTimeFormat([], {
            day: "numeric",
            month: "short",
            year: "numeric"
        }).format(date);
    }

    function scrollToBottom() {
        messages.scrollTop = messages.scrollHeight;
    }

    function extractData(result) {
        return result && result.data
            ? result.data
            : result;
    }

    function extractArray(result, possibleKeys) {
        const data = extractData(result);

        if (Array.isArray(data)) {
            return data;
        }

        for (const key of possibleKeys) {
            if (Array.isArray(data?.[key])) {
                return data[key];
            }
        }

        return [];
    }

    // -----------------------------------------
    // OPEN AND CLOSE CHAT
    // -----------------------------------------

    function openAssistant() {
        panel.hidden = false;

        launcher.setAttribute("aria-expanded", "true");

        if (!messages.children.length) {
            showWelcomeMessage();
        }

        loadConversations({
            silent: true
        });

        input.focus();
        scrollToBottom();
    }

    function closeAssistant() {
        panel.hidden = true;

        launcher.setAttribute("aria-expanded", "false");

        launcher.focus();
    }

    launcher.addEventListener("click", () => {
        if (panel.hidden) {
            openAssistant();
        } else {
            closeAssistant();
        }
    });

    closeButton.addEventListener("click", closeAssistant);

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !panel.hidden) {
            if (!historyPanel.hidden) {
                closeHistoryPanel();
            } else {
                closeAssistant();
            }
        }
    });

    // -----------------------------------------
    // MESSAGE DISPLAY
    // -----------------------------------------

    function addMessage(content, sender = "assistant", options = {}) {

        const message = document.createElement("div");

        message.className = sender === "user"
            ? "ai-message ai-message-user"
            : "ai-message ai-message-assistant";

        const bubble = document.createElement("div");
        bubble.className = "ai-message-bubble";

        if (options.imageUrl) {
            const imageWrapper = document.createElement("div");
            imageWrapper.className = "ai-message-image-wrapper";

            const image = document.createElement("img");

            image.src = options.imageUrl;
            image.alt = "Photograph shared for plant assessment";
            image.loading = "lazy";

            if (options.revokeImageUrl) {
                image.addEventListener("load", () => {
                    URL.revokeObjectURL(options.imageUrl);
                }, { once: true });

                image.addEventListener("error", () => {
                    URL.revokeObjectURL(options.imageUrl);
                }, { once: true });
            }

            imageWrapper.appendChild(image);
            bubble.appendChild(imageWrapper);
        }

        if (content) {
            const messageText = document.createElement("div");

            messageText.className = "ai-message-text";
            messageText.textContent = content;

            bubble.appendChild(messageText);
        }

        const metadata = document.createElement("div");
        metadata.className = "ai-message-meta";

        const time = document.createElement("span");

        time.className = "ai-message-time";
        time.textContent = options.time || getMessageTime();

        metadata.appendChild(time);

        if (sender === "user") {
            const status = document.createElement("span");

            status.className = "ai-message-status";
            status.textContent = options.status || "✓✓";
            status.setAttribute("aria-label", "Message sent");

            metadata.appendChild(status);
        }

        bubble.appendChild(metadata);
        message.appendChild(bubble);

        messages.appendChild(message);

        scrollToBottom();

        return message;
    }

    // -----------------------------------------
    // LOAD SAVED IMAGE
    // -----------------------------------------

    async function loadSavedImage(messageId, imageElement) {

        if (!messageId || !imageElement) {
            return;
        }

        try {
            const response = await fetchWithTimeout(
                `${API_URL}/disease/images/${encodeURIComponent(messageId)}`,
                {
                    method: "GET",
                    headers: getAuthHeaders()
                },
                REQUEST_TIMEOUT
            );

            if (!response.ok) {
                throw new Error(
                    response.status === 404
                        ? "Saved photograph is unavailable."
                        : "Could not load saved photograph."
                );
            }

            const blob = await response.blob();
            const imageUrl = URL.createObjectURL(blob);

            imageElement.src = imageUrl;

            imageElement.addEventListener("load", () => {
                URL.revokeObjectURL(imageUrl);
            }, { once: true });

            imageElement.addEventListener("error", () => {
                URL.revokeObjectURL(imageUrl);
            }, { once: true });

        } catch (error) {
            console.error("Could not load saved SmartAgri image:", error);

            imageElement.alt = "The saved photograph could not be loaded.";
        }
    }

    // -----------------------------------------
    // DISPLAY SAVED MESSAGE
    // -----------------------------------------

    function displaySavedMessage(savedMessage) {

        const sender = savedMessage.role === "user"
            ? "user"
            : "assistant";

        const isImage = savedMessage.message_type === "image";

        const messageElement = addMessage(
            savedMessage.content || "",
            sender,
            {
                time: getMessageTime(savedMessage.created_at)
            }
        );

        if (isImage) {
            const bubble = messageElement.querySelector(
                ".ai-message-bubble"
            );

            const imageWrapper = document.createElement("div");
            imageWrapper.className = "ai-message-image-wrapper";

            const image = document.createElement("img");

            image.alt = savedMessage.attachment_name ||
                "Photograph shared for plant assessment";

            image.loading = "lazy";

            imageWrapper.appendChild(image);

            const textElement = bubble.querySelector(".ai-message-text");

            if (textElement) {
                bubble.insertBefore(imageWrapper, textElement);
            } else {
                const metadata = bubble.querySelector(".ai-message-meta");

                bubble.insertBefore(imageWrapper, metadata);
            }

            loadSavedImage(savedMessage.id, image);
        }

        return messageElement;
    }

    // -----------------------------------------
    // WELCOME MESSAGE
    // -----------------------------------------

    function showWelcomeMessage() {

        const welcome = document.createElement("div");

        welcome.className = "ai-chat-welcome";

        const heading = document.createElement("strong");

        heading.textContent = "Welcome to SmartAgri! 🌱";

        const description = document.createElement("p");

        description.textContent =
            "Hello! I'm your farming assistant. Ask me about your farms, crops, disease assessments or farming practices. You can also attach a plant photograph for an image assessment.";

        const time = document.createElement("span");

        time.className = "ai-message-time";
        time.textContent = getMessageTime();

        welcome.appendChild(heading);
        welcome.appendChild(description);
        welcome.appendChild(time);

        messages.appendChild(welcome);

        quickPrompts.hidden = false;

        scrollToBottom();
    }

    // -----------------------------------------
    // TYPING INDICATOR
    // -----------------------------------------

    function showTypingIndicator(labelText = "typing") {

        removeTypingIndicator();

        const indicator = document.createElement("div");

        indicator.id = "aiTypingIndicator";
        indicator.className =
            "ai-message ai-message-assistant ai-typing";

        const bubble = document.createElement("div");

        bubble.className = "ai-message-bubble";

        const label = document.createElement("span");

        label.className = "ai-typing-label";
        label.textContent = labelText;

        const dots = document.createElement("span");

        dots.className = "ai-typing-dots";
        dots.textContent = "•••";

        bubble.appendChild(label);
        bubble.appendChild(dots);

        indicator.appendChild(bubble);
        messages.appendChild(indicator);

        scrollToBottom();
    }

    function removeTypingIndicator() {
        const indicator = document.getElementById("aiTypingIndicator");

        if (indicator) {
            indicator.remove();
        }
    }

    // -----------------------------------------
    // IMAGE ATTACHMENT HELPERS
    // -----------------------------------------

    function formatFileSize(bytes) {
        if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(1)} KB`;
        }

        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function clearAttachment() {

        selectedImage = null;

        if (selectedImageUrl) {
            URL.revokeObjectURL(selectedImageUrl);
            selectedImageUrl = null;
        }

        attachmentImage.removeAttribute("src");
        attachmentFileName.textContent = "";
        attachmentFileSize.textContent = "";
        attachmentCropName.value = "";

        attachmentPreview.hidden = true;

        fileInput.value = "";
    }

    function selectAttachment(file) {

        if (!file) {
            return;
        }

        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
            addMessage(
                "Unsupported image format. Please choose a JPEG, PNG or WebP photograph."
            );

            fileInput.value = "";
            return;
        }

        if (file.size > MAX_IMAGE_BYTES) {
            addMessage(
                "This photograph is too large. Please select an image smaller than or equal to 8 MB."
            );

            fileInput.value = "";
            return;
        }

        if (file.size === 0) {
            addMessage(
                "The selected image is empty. Please choose another photograph."
            );

            fileInput.value = "";
            return;
        }

        clearAttachment();

        selectedImage = file;
        selectedImageUrl = URL.createObjectURL(file);

        attachmentImage.src = selectedImageUrl;
        attachmentFileName.textContent = file.name;
        attachmentFileSize.textContent = formatFileSize(file.size);

        attachmentPreview.hidden = false;

        input.placeholder = "Describe what you noticed (optional)...";

        input.focus();
        scrollToBottom();
    }

    attachButton.addEventListener("click", () => {
        if (!isSending) {
            fileInput.click();
        }
    });

    fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];

        if (file) {
            selectAttachment(file);
        }
    });

    attachmentRemove.addEventListener("click", () => {

        if (isSending) {
            return;
        }

        clearAttachment();

        input.placeholder = "Type a message...";
        input.focus();
    });

    // -----------------------------------------
    // REQUEST HELPER
    // -----------------------------------------

    async function fetchWithTimeout(
        url,
        options,
        timeout = REQUEST_TIMEOUT
    ) {
        const controller = new AbortController();

        const timeoutId = setTimeout(() => {
            controller.abort();
        }, timeout);

        try {
            return await fetch(url, {
                ...options,
                signal: controller.signal
            });
        } finally {
            clearTimeout(timeoutId);
        }
    }

    async function readJsonResponse(response) {
        try {
            return await response.json();
        } catch {
            throw new Error(
                "The server returned an invalid response."
            );
        }
    }

    function getRequestError(error) {

        if (error.name === "AbortError") {
            return "The request took too long. Please check your connection and try again.";
        }

        if (error instanceof TypeError) {
            return "SmartAgri could not reach the backend. Please make sure your server is running on port 5000.";
        }

        return error.message ||
            "Something went wrong. Please try again.";
    }

    // -----------------------------------------
    // CONVERSATION HISTORY PANEL
    // -----------------------------------------

    function openHistoryPanel() {
        historyPanel.hidden = false;

        historyButton.setAttribute("aria-expanded", "true");

        loadConversations();
    }

    function closeHistoryPanel() {
        historyPanel.hidden = true;

        historyButton.setAttribute("aria-expanded", "false");

        input.focus();
    }

    historyButton.addEventListener("click", () => {
        if (historyPanel.hidden) {
            openHistoryPanel();
        } else {
            closeHistoryPanel();
        }
    });

    historyClose.addEventListener("click", closeHistoryPanel);

    function showHistoryLoading() {
        historyList.replaceChildren();

        const loading = document.createElement("div");

        loading.className = "ai-history-loading";
        loading.textContent = "Loading your conversations...";

        historyList.appendChild(loading);
    }

    function showHistoryEmpty() {
        historyList.replaceChildren();

        const empty = document.createElement("div");

        empty.className = "ai-history-empty";
        empty.textContent =
            "No saved conversations yet. Start chatting and your conversations will appear here.";

        historyList.appendChild(empty);
    }

    function renderConversationList() {

        historyList.replaceChildren();

        if (!conversationList.length) {
            showHistoryEmpty();
            return;
        }

        conversationList.forEach(conversation => {

            const item = document.createElement("button");

            item.type = "button";
            item.className = "ai-history-item";

            if (
                conversationId !== null &&
                String(conversation.id) === String(conversationId)
            ) {
                item.classList.add("active");
            }

            const content = document.createElement("span");

            content.className = "ai-history-item-content";

            const title = document.createElement("span");

            title.className = "ai-history-item-title";
            title.textContent =
                conversation.title || "New conversation";

            const date = document.createElement("span");

            date.className = "ai-history-item-date";

            date.textContent = getConversationDate(
                conversation.last_message_at ||
                conversation.updated_at ||
                conversation.created_at
            );

            content.appendChild(title);
            content.appendChild(date);

            item.appendChild(content);

            item.addEventListener("click", () => {
                openConversation(conversation.id);
            });

            historyList.appendChild(item);
        });
    }

    async function loadConversations(options = {}) {

        if (isLoadingHistory) {
            return;
        }

        if (!getToken()) {
            return;
        }

        isLoadingHistory = true;

        if (!options.silent) {
            showHistoryLoading();
        }

        try {

            const response = await fetchWithTimeout(
                `${API_URL}/ai-assistant/conversations`,
                {
                    method: "GET",
                    headers: getAuthHeaders()
                }
            );

            const result = await readJsonResponse(response);

            if (response.status === 401 || response.status === 403) {
                throw new Error(
                    "Your login session has expired. Please sign in again."
                );
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                    "Could not load your conversations."
                );
            }

            conversationList = extractArray(
                result,
                ["conversations", "items", "rows"]
            );

            renderConversationList();

        } catch (error) {

            console.error(
                "SmartAgri conversation history error:",
                error
            );

            if (!options.silent) {
                historyList.replaceChildren();

                const errorElement = document.createElement("div");

                errorElement.className = "ai-history-empty";
                errorElement.textContent = getRequestError(error);

                historyList.appendChild(errorElement);
            }

        } finally {
            isLoadingHistory = false;
        }
    }

    // -----------------------------------------
    // OPEN A SAVED CONVERSATION
    // -----------------------------------------

    async function openConversation(id) {

        if (isSending) {
            return;
        }

        if (!id) {
            return;
        }

        setSendingState(true);

        messages.replaceChildren();

        quickPrompts.hidden = true;

        closeHistoryPanel();

        showTypingIndicator("loading conversation");

        try {

            const response = await fetchWithTimeout(
                `${API_URL}/ai-assistant/conversations/${encodeURIComponent(id)}/messages`,
                {
                    method: "GET",
                    headers: getAuthHeaders()
                }
            );

            const result = await readJsonResponse(response);

            if (response.status === 401 || response.status === 403) {
                throw new Error(
                    "Your login session has expired. Please sign in again."
                );
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                    "Could not open this conversation."
                );
            }

            const savedMessages = extractArray(
                result,
                ["messages", "items", "rows"]
            );

            conversationId = id;

            conversationHistory = [];

            removeTypingIndicator();

            if (!savedMessages.length) {
                showWelcomeMessage();
            } else {

                for (const savedMessage of savedMessages) {
                    displaySavedMessage(savedMessage);

                    if (
                        savedMessage.role === "user" ||
                        savedMessage.role === "assistant"
                    ) {
                        conversationHistory.push({
                            role: savedMessage.role,
                            content: savedMessage.content || ""
                        });
                    }
                }

                conversationHistory = conversationHistory.slice(
                    -MAX_HISTORY_MESSAGES
                );
            }

            renderConversationList();

            scrollToBottom();

        } catch (error) {

            removeTypingIndicator();

            console.error(
                "SmartAgri conversation loading error:",
                error
            );

            addMessage(getRequestError(error), "assistant");

        } finally {

            setSendingState(false);

            input.focus();
        }
    }

    // -----------------------------------------
    // START A NEW CONVERSATION
    // -----------------------------------------

    function startNewChat() {

        if (isSending) {
            return;
        }

        conversationId = null;
        conversationHistory = [];

        messages.replaceChildren();

        quickPrompts.hidden = false;

        clearAttachment();

        input.value = "";
        input.placeholder = "Type a message...";
        input.style.height = "auto";

        closeHistoryPanel();

        showWelcomeMessage();

        renderConversationList();

        input.focus();
    }

    newChatButton.addEventListener("click", startNewChat);

    // -----------------------------------------
    // UPDATE INPUT CONTROLS
    // -----------------------------------------

    function setSendingState(sending) {

        isSending = sending;

        input.disabled = sending;
        sendButton.disabled = sending;
        attachButton.disabled = sending;
        attachmentRemove.disabled = sending;
        attachmentCropName.disabled = sending;
        newChatButton.disabled = sending;
        historyButton.disabled = sending;

        if (sending) {
            sendButton.classList.add("is-loading");
        } else {
            sendButton.classList.remove("is-loading");
        }
    }

    // -----------------------------------------
    // NORMAL TEXT CHAT - GROQ
    // -----------------------------------------

    async function sendQuestion(question) {

        const cleanedQuestion = question.trim();

        if (!cleanedQuestion || isSending) {
            return;
        }

        if (cleanedQuestion.length > MAX_QUESTION_LENGTH) {
            addMessage(
                "Your message is too long. Please keep it within 1500 characters."
            );

            return;
        }

        if (!getToken()) {
            addMessage(
                "Your login session could not be found. Please sign in again."
            );

            return;
        }

        setSendingState(true);

        quickPrompts.hidden = true;

        addMessage(cleanedQuestion, "user");

        input.value = "";
        input.style.height = "auto";

        showTypingIndicator();

        try {

            const response = await fetchWithTimeout(
                `${API_URL}/ai-assistant/chat`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json",
                        ...getAuthHeaders()
                    },

                    body: JSON.stringify({
                        question: cleanedQuestion,
                        conversationId: conversationId
                    })
                }
            );

            const result = await readJsonResponse(response);

            if (response.status === 401 || response.status === 403) {
                throw new Error(
                    "Your login session has expired. Please sign in again."
                );
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                    "The assistant could not process your message."
                );
            }

            const data = extractData(result);

            const answer = data?.answer;

            if (typeof answer !== "string" || !answer.trim()) {
                throw new Error(
                    "The assistant returned an empty response. Please try again."
                );
            }

            if (data.conversationId) {
                conversationId = data.conversationId;
            }

            removeTypingIndicator();

            addMessage(answer, "assistant");

            conversationHistory.push(
                {
                    role: "user",
                    content: cleanedQuestion
                },
                {
                    role: "assistant",
                    content: answer.trim()
                }
            );

            conversationHistory = conversationHistory.slice(
                -MAX_HISTORY_MESSAGES
            );

            await loadConversations({
                silent: true
            });

        } catch (error) {

            removeTypingIndicator();

            console.error(
                "SmartAgri AI Assistant error:",
                error
            );

            addMessage(getRequestError(error), "assistant");

        } finally {

            setSendingState(false);

            input.focus();
            scrollToBottom();
        }
    }

    // -----------------------------------------
    // IMAGE ASSESSMENT RESPONSE
    // -----------------------------------------

    function formatAssessmentResponse(result) {

        const crop = result.crop || {};

        const assessment =
            result.assessment &&
            typeof result.assessment === "object"
                ? result.assessment
                : result;

        const suggestions = Array.isArray(assessment.suggestions)
            ? assessment.suggestions
            : Array.isArray(result.suggestions)
                ? result.suggestions
                : [];

        const cropName =
            crop.name ||
            crop.cropName ||
            crop.crop_name ||
            "your plant";

        const cropVariety =
            crop.variety ||
            crop.cropVariety ||
            "";

        const growthStage =
            crop.growthStage ||
            crop.growth_stage ||
            "";

        const paragraphs = [];

        const isHealthy =
            assessment.isHealthy !== undefined
                ? assessment.isHealthy
                : result.isHealthy;

        if (isHealthy === true) {

            paragraphs.push(
                `I've looked at the photograph of your ${cropName}. The image assessment did not detect a clear sign of disease. That's encouraging, but keep monitoring the plant for any changes.`
            );

        } else if (isHealthy === false) {

            paragraphs.push(
                `I've looked at the photograph of your ${cropName}, and the assessment suggests there may be a plant health problem. Let's look at what the image has picked up.`
            );

        } else {

            paragraphs.push(
                `I've looked at the photograph of your ${cropName}, but the result is not clear enough to identify the problem confidently.`
            );
        }

        if (cropVariety) {
            paragraphs.push(
                `The recorded variety is ${cropVariety}.`
            );
        }

        if (growthStage) {
            paragraphs.push(
                `Your crop is recorded as being at the ${growthStage} stage.`
            );
        }

        if (suggestions.length > 0) {

            const findings = suggestions.slice(0, 3);

            for (const suggestion of findings) {

                const name =
                    suggestion.name ||
                    suggestion.diseaseName ||
                    "An unidentified plant health issue";

                let description = `One possibility is ${name}.`;

                const probability =
                    suggestion.probabilityPercent !== undefined &&
                    suggestion.probabilityPercent !== null
                        ? Number(suggestion.probabilityPercent)
                        : Number(suggestion.probability);

                if (
                    Number.isFinite(probability) &&
                    probability >= 0 &&
                    probability <= 100
                ) {
                    description +=
                        ` The image model reported a confidence of ${probability}%.`;
                }

                if (suggestion.description) {
                    description += ` ${suggestion.description}`;
                }

                if (suggestion.cause) {
                    description +=
                        ` A possible cause is ${suggestion.cause}`;

                    if (!/[.!?]$/.test(description)) {
                        description += ".";
                    }
                }

                paragraphs.push(description);
            }

            const firstTreatment = suggestions[0]?.treatment || {};

            if (firstTreatment.general) {
                paragraphs.push(firstTreatment.general);
            }

            if (
                Array.isArray(firstTreatment.biological) &&
                firstTreatment.biological.length
            ) {
                paragraphs.push(
                    `Some biological options mentioned in the assessment include ${firstTreatment.biological.join(", ")}.`
                );
            }

            if (
                Array.isArray(firstTreatment.prevention) &&
                firstTreatment.prevention.length
            ) {
                paragraphs.push(
                    `You can also help prevent further problems by ${firstTreatment.prevention.join(", ")}.`
                );
            }

            if (
                Array.isArray(firstTreatment.chemical) &&
                firstTreatment.chemical.length
            ) {
                paragraphs.push(
                    `The assessment also lists these possible chemical options: ${firstTreatment.chemical.join(", ")}. Please confirm that a product is suitable for your crop and the suspected problem with an agricultural officer before applying it.`
                );
            }

        } else {

            paragraphs.push(
                "The image assessment did not return a specific disease suggestion. A closer look at the affected leaves, stems or fruits may help us understand what is happening."
            );
        }

        const notes =
            assessment.notes ||
            result.notes ||
            "";

        if (notes) {
            paragraphs.push(
                `You also mentioned that ${notes}`
            );
        }

        const disclaimer =
            assessment.disclaimer ||
            result.disclaimer ||
            "";

        if (disclaimer) {
            paragraphs.push(disclaimer);
        } else {
            paragraphs.push(
                "Remember that an image assessment is only an indication, not a confirmed diagnosis. Have a qualified agricultural officer check the crop before making major treatment decisions."
            );
        }

        paragraphs.push(
            "Are the affected leaves showing spots, yellowing or wilting?"
        );

        return paragraphs.join("\n\n");
    }

    // -----------------------------------------
    // IMAGE ASSESSMENT REQUEST
    // -----------------------------------------

    async function sendImageForAssessment() {

        if (!selectedImage || isSending) {
            return;
        }

        if (!getToken()) {
            addMessage(
                "Your login session could not be found. Please sign in again."
            );

            return;
        }

        const image = selectedImage;
        const cropName = attachmentCropName.value.trim();
        const notes = input.value.trim();

        if (notes.length > MAX_QUESTION_LENGTH) {
            addMessage(
                "Your observation is too long. Please keep it within 1500 characters."
            );

            return;
        }

        const formData = new FormData();

        formData.append("image", image);

        if (cropName) {
            formData.append("crop_name", cropName);
        }

        if (notes) {
            formData.append("observation_notes", notes);
        }

        // Attach this assessment to the currently active conversation.
        if (conversationId !== null) {
            formData.append("conversationId", String(conversationId));
        }

        setSendingState(true);

        quickPrompts.hidden = true;

        const messageImageUrl = URL.createObjectURL(image);

        addMessage(
            notes || "Please assess this plant photograph.",
            "user",
            {
                imageUrl: messageImageUrl,
                revokeImageUrl: true
            }
        );

        input.value = "";
        input.style.height = "auto";

        clearAttachment();

        input.placeholder = "Type a message...";

        showTypingIndicator("assessing photograph");

        try {

            const response = await fetchWithTimeout(
                `${API_URL}/disease/analyze`,
                {
                    method: "POST",

                    headers: getAuthHeaders(),

                    body: formData
                }
            );

            const result = await readJsonResponse(response);

            if (response.status === 401 || response.status === 403) {
                throw new Error(
                    "Your login session has expired. Please sign in again."
                );
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                    "The image assessment could not be completed."
                );
            }

            const data = extractData(result);

            const assessmentMessage =
                formatAssessmentResponse(data);

            if (data.conversationId) {
                conversationId = data.conversationId;
            }

            removeTypingIndicator();

            addMessage(assessmentMessage, "assistant");

            conversationHistory.push(
                {
                    role: "user",
                    content:
                        `The farmer shared a plant photograph for image assessment. Crop: ${data.crop?.name || cropName || "Unspecified plant"}. Observation: ${notes || "No observation supplied"}.`
                },
                {
                    role: "assistant",
                    content: assessmentMessage
                }
            );

            conversationHistory = conversationHistory.slice(
                -MAX_HISTORY_MESSAGES
            );

            await loadConversations({
                silent: true
            });

        } catch (error) {

            removeTypingIndicator();

            console.error(
                "SmartAgri image assessment error:",
                error
            );

            addMessage(
                getRequestError(error),
                "assistant"
            );

        } finally {

            setSendingState(false);

            input.focus();
            scrollToBottom();
        }
    }

    // -----------------------------------------
    // FORM SUBMISSION
    // -----------------------------------------

    form.addEventListener("submit", event => {

        event.preventDefault();

        if (isSending) {
            return;
        }

        if (selectedImage) {
            sendImageForAssessment();
            return;
        }

        sendQuestion(input.value);
    });

    // -----------------------------------------
    // ENTER SENDS; SHIFT + ENTER ADDS A LINE
    // -----------------------------------------

    input.addEventListener("keydown", event => {

        if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.isComposing
        ) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    // -----------------------------------------
    // AUTO-RESIZE MESSAGE INPUT
    // -----------------------------------------

    input.addEventListener("input", () => {

        input.style.height = "auto";

        input.style.height =
            `${Math.min(input.scrollHeight, 110)}px`;
    });

    // -----------------------------------------
    // QUICK PROMPTS
    // -----------------------------------------

    quickPrompts.addEventListener("click", event => {

        const button = event.target.closest(
            "button[data-question]"
        );

        if (!button) {
            return;
        }

        sendQuestion(button.dataset.question);
    });

    // -----------------------------------------
    // CLEAN UP TEMPORARY IMAGE URL
    // -----------------------------------------

    window.addEventListener("beforeunload", () => {

        if (selectedImageUrl) {
            URL.revokeObjectURL(selectedImageUrl);
        }
    });

    // -----------------------------------------
    // INITIALIZE
    // -----------------------------------------

    console.info(
        "SmartAgri AI Assistant initialized successfully."
    );

});
