document.addEventListener("DOMContentLoaded", () => {


    const API_URL = "http://localhost:5000/api";
    
    const registerForm = document.getElementById("registerForm");
    
    const fullName = document.getElementById("fullName");
    const email = document.getElementById("email");
    const phone = document.getElementById("phone");
    const location = document.getElementById("location");
    const password = document.getElementById("password");
    const confirmPassword = document.getElementById("confirmPassword");
    
    const registerButton =
        document.getElementById("registerButton");
    
    const buttonText =
        document.getElementById("buttonText");
    
    const buttonLoader =
        document.getElementById("buttonLoader");
    
    const errorMessage =
        document.getElementById("errorMessage");
    
    const errorText =
        document.getElementById("errorText");
    
    const successMessage =
        document.getElementById("successMessage");
    
    const generatedFarmerId =
        document.getElementById("generatedFarmerId");
    
    
    /* =====================================================
       PASSWORD TOGGLE
       ===================================================== */
    
    const togglePassword =
        document.getElementById("togglePassword");
    
    const toggleConfirmPassword =
        document.getElementById("toggleConfirmPassword");
    
    
    togglePassword.addEventListener("click", () => {
    
        if (password.type === "password") {
    
            password.type = "text";
            togglePassword.textContent = "🙈";
    
        } else {
    
            password.type = "password";
            togglePassword.textContent = "👁";
    
        }
    
    });
    
    
    toggleConfirmPassword.addEventListener("click", () => {
    
        if (confirmPassword.type === "password") {
    
            confirmPassword.type = "text";
            toggleConfirmPassword.textContent = "🙈";
    
        } else {
    
            confirmPassword.type = "password";
            toggleConfirmPassword.textContent = "👁";
    
        }
    
    });
    
    
    /* =====================================================
       SHOW ERROR
       ===================================================== */
    
    function showError(message) {
    
        errorText.textContent = message;
    
        errorMessage.style.display = "flex";
    
        successMessage.style.display = "none";
    
        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    
    }
    
    
    /* =====================================================
       HIDE ERROR
       ===================================================== */
    
    function hideMessages() {
    
        errorMessage.style.display = "none";
    
        successMessage.style.display = "none";
    
    }
    
    
    /* =====================================================
       LOADING STATE
       ===================================================== */
    
    function setLoading(loading) {
    
        registerButton.disabled = loading;
    
        if (loading) {
    
            buttonText.style.display = "none";
    
            buttonLoader.style.display = "inline-block";
    
        } else {
    
            buttonText.style.display = "inline";
    
            buttonLoader.style.display = "none";
    
        }
    
    }
    
    
    /* =====================================================
       FORM SUBMISSION
       ===================================================== */
    
    registerForm.addEventListener("submit", async (event) => {
    
        event.preventDefault();
    
        hideMessages();
    
    
        const nameValue =
            fullName.value.trim();
    
        const emailValue =
            email.value.trim();
    
        const phoneValue =
            phone.value.trim();
    
        const locationValue =
            location.value.trim();
    
        const passwordValue =
            password.value;
    
        const confirmPasswordValue =
            confirmPassword.value;
    
    
        /* VALIDATION */
    
        if (!nameValue) {
    
            showError("Please enter your full name.");
    
            fullName.focus();
    
            return;
        }
    
    
        if (!emailValue) {
    
            showError("Please enter your email address.");
    
            email.focus();
    
            return;
        }
    
    
        if (!phoneValue) {
    
            showError("Please enter your phone number.");
    
            phone.focus();
    
            return;
        }
    
    
        if (!locationValue) {
    
            showError("Please enter your farm or county location.");
    
            location.focus();
    
            return;
        }
    
    
        if (passwordValue.length < 6) {
    
            showError(
                "Password must contain at least 6 characters."
            );
    
            password.focus();
    
            return;
        }
    
    
        if (passwordValue !== confirmPasswordValue) {
    
            showError(
                "The passwords do not match."
            );
    
            confirmPassword.focus();
    
            return;
        }
    
    
        setLoading(true);
    
    
        try {
    
            const response = await fetch(
                `${API_URL}/auth/register`,
                {
                    method: "POST",
    
                    headers: {
                        "Content-Type": "application/json"
                    },
    
                    body: JSON.stringify({
    
                        fullName: nameValue,
    
                        email: emailValue,
    
                        phone: phoneValue,
    
                        location: locationValue,
    
                        password: passwordValue
    
                    })
                }
            );
    
    
            /*
             * Read response as text first.
             *
             * This prevents:
             * Unexpected token '<'
             *
             * when the server accidentally returns HTML.
             */
    
            const rawResponse =
                await response.text();
    
    
            let data;
    
    
            try {
    
                data = JSON.parse(rawResponse);
    
            } catch (jsonError) {
    
                console.error(
                    "Server returned invalid JSON:",
                    rawResponse
                );
    
                throw new Error(
                    "The server returned an invalid response. Check that the SmartAgri backend is running."
                );
    
            }
    
    
            if (!response.ok) {
    
                throw new Error(
                    data.message ||
                    data.error ||
                    "Registration failed."
                );
    
            }
    
    
            /*
             * Farmer ID can be returned under
             * several common property names.
             */
    
            const farmerId =
                data.farmerId ||
                data.user?.farmerId ||
                data.data?.farmerId ||
                data.user?.farmer_id ||
                data.data?.farmer_id;
    
    
            if (!farmerId) {
    
                console.error(
                    "Registration response:",
                    data
                );
    
                throw new Error(
                    "Registration succeeded, but the server did not return a Farmer ID."
                );
    
            }
    
    
            /* SUCCESS */
    
            generatedFarmerId.textContent =
                farmerId;
    
            successMessage.style.display = "flex";
    
            registerForm.style.display = "none";
    
    
            /*
             * Save Farmer ID locally so the login
             * page can optionally use it.
             */
    
            localStorage.setItem(
                "smartAgriFarmerId",
                farmerId
            );
    
    
            /*
             * Save registration status.
             */
    
            localStorage.setItem(
                "smartAgriRegistrationComplete",
                "true"
            );
    
    
            console.log(
                "Farmer registered successfully:",
                farmerId
            );
    
    
        } catch (error) {
    
            console.error(
                "Registration error:",
                error
            );
    
            showError(
                error.message ||
                "Unable to register. Please try again."
            );
    
        } finally {
    
            setLoading(false);
    
        }
    
    });
    
    });
    