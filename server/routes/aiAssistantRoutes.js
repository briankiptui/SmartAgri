"use strict";

const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    askFarmerAssistant,
    createConversation,
    listConversations,
    getConversationMessages,
    getConversationHistory,
    saveConversationExchange,
    deleteConversation
} = require("../services/aiAssistantService");

// All AI assistant endpoints require authentication.
router.use(authMiddleware);


// =========================================================
// VALIDATION HELPERS
// =========================================================

function getValidId(value) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }

    return id;
}


function getAuthenticatedUserId(req) {
    return getValidId(req.user?.id);
}


function sendAuthenticationError(res) {
    return res.status(401).json({
        success: false,
        message: "Your login session is invalid. Please sign in again."
    });
}


function sendServerError(res, message) {
    return res.status(500).json({
        success: false,
        message
    });
}


// =========================================================
// GET ASSISTANT STATUS
// GET /api/ai-assistant/status
// =========================================================

router.get("/status", (req, res) => {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
        return sendAuthenticationError(res);
    }

    return res.status(200).json({
        success: true,
        message: "SmartAgri AI assistant is available.",
        authenticated: true
    });
});


// =========================================================
// LIST FARMER CONVERSATIONS
// GET /api/ai-assistant/conversations
// =========================================================

router.get("/conversations", async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);

        if (!userId) {
            return sendAuthenticationError(res);
        }

        const conversations = await listConversations(userId);

        return res.status(200).json({
            success: true,
            data: {
                conversations: Array.isArray(conversations)
                    ? conversations
                    : []
            }
        });

    } catch (error) {
        console.error(
            "Load AI conversations error:",
            error
        );

        return sendServerError(
            res,
            "Unable to load your previous conversations right now."
        );
    }
});


// =========================================================
// CREATE NEW CONVERSATION
// POST /api/ai-assistant/conversations
// =========================================================

router.post("/conversations", async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);

        if (!userId) {
            return sendAuthenticationError(res);
        }

        const requestedTitle =
            typeof req.body?.title === "string"
                ? req.body.title.trim()
                : "";

        const title = (
            requestedTitle || "New conversation"
        ).slice(0, 200);

        const conversation = await createConversation(
            userId,
            title
        );

        if (!conversation || !conversation.id) {
            throw new Error(
                "Conversation creation returned no valid ID."
            );
        }

        return res.status(201).json({
            success: true,
            message: "New conversation created.",
            data: {
                conversation
            }
        });

    } catch (error) {
        console.error(
            "Create AI conversation error:",
            error
        );

        return sendServerError(
            res,
            "Unable to start a new conversation right now."
        );
    }
});


// =========================================================
// GET CONVERSATION MESSAGES
// GET /api/ai-assistant/conversations/:id/messages
// =========================================================

router.get("/conversations/:id/messages", async (req, res) => {
    try {
        // FIXED: Pass req to get the authenticated farmer ID.
        const userId = getAuthenticatedUserId(req);

        const conversationId = getValidId(req.params.id);

        if (!userId) {
            return sendAuthenticationError(res);
        }

        if (!conversationId) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        // The service must verify that this conversation
        // belongs to the authenticated farmer.
        const messages = await getConversationMessages(
            userId,
            conversationId
        );

        if (messages === null) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        return res.status(200).json({
            success: true,
            data: {
                conversationId,
                messages: Array.isArray(messages)
                    ? messages
                    : []
            }
        });

    } catch (error) {
        console.error(
            "Load AI messages error:",
            error
        );

        return sendServerError(
            res,
            "Unable to load this conversation right now."
        );
    }
});


// =========================================================
// DELETE CONVERSATION
// DELETE /api/ai-assistant/conversations/:id
// =========================================================

router.delete("/conversations/:id", async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);

        const conversationId = getValidId(req.params.id);

        if (!userId) {
            return sendAuthenticationError(res);
        }

        if (!conversationId) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        // The service must only delete conversations
        // belonging to this authenticated farmer.
        const deleted = await deleteConversation(
            userId,
            conversationId
        );

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Conversation deleted successfully."
        });

    } catch (error) {
        console.error(
            "Delete AI conversation error:",
            error
        );

        return sendServerError(
            res,
            "Unable to delete this conversation right now."
        );
    }
});


// =========================================================
// SEND MESSAGE TO AI ASSISTANT
// POST /api/ai-assistant/chat
// =========================================================

router.post("/chat", async (req, res) => {
    let createdConversationId = null;

    try {
        const userId = getAuthenticatedUserId(req);

        if (!userId) {
            return sendAuthenticationError(res);
        }

        const question =
            typeof req.body?.question === "string"
                ? req.body.question.trim()
                : "";

        const suppliedConversationId =
            req.body?.conversationId;


        // -------------------------------------------------
        // VALIDATE QUESTION
        // -------------------------------------------------

        if (!question) {
            return res.status(400).json({
                success: false,
                message: "Please enter a farming question."
            });
        }

        if (question.length > 1500) {
            return res.status(400).json({
                success: false,
                message: "Your question cannot exceed 1500 characters."
            });
        }


        // -------------------------------------------------
        // FIND OR CREATE CONVERSATION
        // -------------------------------------------------

        let activeConversationId;

        const isNewConversation =
            suppliedConversationId === undefined ||
            suppliedConversationId === null ||
            suppliedConversationId === "";

        if (isNewConversation) {
            const conversation = await createConversation(
                userId,
                question.slice(0, 200)
            );

            if (!conversation || !conversation.id) {
                throw new Error(
                    "Unable to create a new conversation."
                );
            }

            activeConversationId = getValidId(
                conversation.id
            );

            if (!activeConversationId) {
                throw new Error(
                    "The new conversation returned an invalid ID."
                );
            }

            createdConversationId = activeConversationId;

        } else {
            activeConversationId = getValidId(
                suppliedConversationId
            );

            if (!activeConversationId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid conversation ID."
                });
            }
        }


        // -------------------------------------------------
        // LOAD CONVERSATION HISTORY
        // -------------------------------------------------

        const conversationHistory =
            await getConversationHistory(
                userId,
                activeConversationId
            );

        if (conversationHistory === null) {
            return res.status(404).json({
                success: false,
                message: "Conversation not found."
            });
        }


        // -------------------------------------------------
        // GENERATE AI RESPONSE
        // -------------------------------------------------

        const result = await askFarmerAssistant(
            userId,
            question,
            conversationHistory
        );

        if (
            !result ||
            typeof result.answer !== "string" ||
            !result.answer.trim()
        ) {
            throw new Error(
                "The AI assistant returned an empty response."
            );
        }

        const answer = result.answer.trim();


        // -------------------------------------------------
        // SAVE USER AND ASSISTANT MESSAGES
        // -------------------------------------------------

        await saveConversationExchange(
            userId,
            activeConversationId,
            question,
            answer
        );


        // -------------------------------------------------
        // RETURN RESPONSE
        // -------------------------------------------------

        return res.status(200).json({
            success: true,
            message: "Response generated successfully.",
            data: {
                conversationId: activeConversationId,
                answer,
                farmer: result.farmer || null,
                context: result.context || null
            }
        });

    } catch (error) {
        console.error(
            "AI assistant chat error:",
            error
        );

        // Remove a newly created conversation if the
        // first message could not be processed.
        if (createdConversationId) {
            try {
                const userId = getAuthenticatedUserId(req);

                if (userId) {
                    await deleteConversation(
                        userId,
                        createdConversationId
                    );
                }

            } catch (cleanupError) {
                console.error(
                    "Conversation cleanup error:",
                    cleanupError
                );
            }
        }

        return sendServerError(
            res,
            "I am having trouble responding right now. Please try again."
        );
    }
});


// =========================================================
// UNKNOWN AI ASSISTANT ENDPOINT
// =========================================================

router.use((req, res) => {
    console.warn(
        "UNMATCHED AI ASSISTANT ROUTE:",
        req.method,
        req.originalUrl
    );

    return res.status(404).json({
        success: false,
        message: "AI assistant endpoint not found.",
        method: req.method,
        path: req.originalUrl
    });
});


module.exports = router;