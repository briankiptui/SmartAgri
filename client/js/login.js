document.addEventListener("DOMContentLoaded", function () {

    const API_URL =
        "http://localhost:5000/api";

    const loginForm =
        document.getElementById("loginForm");

    const message =
        document.getElementById("message");

    const loginButton =
        document.getElementById("loginButton");

    const loginButtonText =
        document.getElementById("loginButtonText");


    /*
    ========================================================
    SHOW MESSAGE
    ========================================================
    */

    function showMessage(text, type) {

        message.textContent = text;

        message.className =
            `message ${type}`;

        message.hidden = false;
    }


    /*
    ========================================================
    HIDE MESSAGE
    ========================================================
    */

    function hideMessage() {

        message.hidden = true;

        message.textContent = "";

        message.className = "message";
    }


    /*
    ========================================================
    LOGIN
    ========================================================
    */

    loginForm.addEventListener(
        "submit",
        async function (event) {

            event.preventDefault();

            hideMessage();


            const farmerId =
                document
                    .getElementById("farmerId")
                    .value
                    .trim()
                    .toUpperCase();


            const password =
                document
                    .getElementById("password")
                    .value;


            if (!farmerId || !password) {

                showMessage(
                    "Please enter your Farmer ID and password.",
                    "error"
                );

                return;
            }


            /*
            ------------------------------------------------
            DISABLE BUTTON
            ------------------------------------------------
            */

            loginButton.disabled = true;

            loginButtonText.textContent =
                "Signing in...";


            try {

                const response =
                    await fetch(
                        `${API_URL}/auth/login`,
                        {
                            method: "POST",

                            headers: {
                                "Content-Type":
                                    "application/json"
                            },

                            body: JSON.stringify({
                                farmer_id: farmerId,
                                password: password
                            })
                        }
                    );


                /*
                ------------------------------------------------
                READ RESPONSE SAFELY
                ------------------------------------------------
                */

                const contentType =
                    response.headers.get(
                        "content-type"
                    );


                if (
                    !contentType ||
                    !contentType.includes(
                        "application/json"
                    )
                ) {

                    throw new Error(
                        "The server returned an unexpected response."
                    );
                }


                const data =
                    await response.json();


                console.log(
                    "Login response:",
                    data
                );


                /*
                ------------------------------------------------
                LOGIN FAILED
                ------------------------------------------------
                */

                if (
                    !response.ok ||
                    !data.success
                ) {

                    showMessage(
                        data.message ||
                        "Login failed. Please check your credentials.",
                        "error"
                    );

                    return;
                }


                /*
                ------------------------------------------------
                SAVE AUTHENTICATION
                ------------------------------------------------
                */

                localStorage.setItem(
                    "smartAgriToken",
                    data.token
                );


                localStorage.setItem(
                    "smartAgriUser",
                    JSON.stringify(data.user)
                );


                /*
                ------------------------------------------------
                CLEAR OLD SECTION
                ------------------------------------------------
                */

                localStorage.removeItem(
                    "smartAgriCurrentSection"
                );


                /*
                ------------------------------------------------
                SUCCESS
                ------------------------------------------------
                */

                showMessage(
                    "Login successful. Opening dashboard...",
                    "success"
                );


                /*
                ------------------------------------------------
                REDIRECT
                ------------------------------------------------
                */

                setTimeout(
                    function () {

                        window.location.href =
                            "dashboard.html";

                    },
                    500
                );


            } catch (error) {

                console.error(
                    "Login error:",
                    error
                );


                showMessage(
                    "Unable to connect to the Smart Agriculture server. Make sure the backend is running on port 5000.",
                    "error"
                );

            } finally {

                loginButton.disabled = false;

                loginButtonText.textContent =
                    "Sign In";

            }

        }
    );

});