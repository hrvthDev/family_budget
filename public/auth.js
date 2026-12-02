
"use strict";

const API_URL = "/api/auth";

// Bejelentkezés után először a családválasztó nyílik meg
const DASHBOARD_URL = "/families.html";

const TOKEN_KEY = "familyBudgetToken";
const FAMILY_ID_KEY = "familyBudgetFamilyId";
const FAMILY_NAME_KEY = "familyBudgetFamilyName";

// HTML elemek

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");

const formTitle = document.getElementById("formTitle");
const formDescription = document.getElementById("formDescription");
const message = document.getElementById("message");

// Üzenet megjelenítése

function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = `message ${type}`;
    message.hidden = false;
}

function clearMessage() {
    message.textContent = "";
    message.hidden = true;
}

// Nézetváltás

function changeView(view) {
    const isLogin = view === "login";

    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;

    loginTab.classList.toggle("active", isLogin);
    registerTab.classList.toggle("active", !isLogin);

    formTitle.textContent = isLogin
        ? "Üdv újra!"
        : "Hozd létre a fiókodat!";

    formDescription.textContent = isLogin
        ? "Jelentkezz be a fiókodba."
        : "Regisztrálj a családi költségvetéshez.";

    clearMessage();
}

// API kommunikáció

async function apiRequest(endpoint, body) {
    let response;

    try {
        response = await fetch(`${API_URL}${endpoint}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(body)
        });
    } catch (error) {
        throw new Error(
            "Nem sikerült kapcsolódni a szerverhez."
        );
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message || "Hiba történt a kérés során."
        );
    }

    return data;
}

// Bejelentkezés

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage();

    const email = document
        .getElementById("loginEmail")
        .value.trim().toLowerCase();

    const password = document
        .getElementById("loginPassword")
        .value;

    const button = loginForm.querySelector(
        'button[type="submit"]'
    );

    button.disabled = true;
    button.textContent = "Bejelentkezés...";

    try {
        const data = await apiRequest("/login", {
            email,
            password
        });

        if (!data.token) {
            throw new Error(
                "A szerver nem küldött vissza tokent."
            );
        }

        // Korábbi családválasztás törlése
        sessionStorage.removeItem(FAMILY_ID_KEY);
        sessionStorage.removeItem(FAMILY_NAME_KEY);

        // JWT eltárolása
        sessionStorage.setItem(
            TOKEN_KEY,
            data.token
        );

        // Átirányítás a családkezelő oldalra
        window.location.replace(DASHBOARD_URL);

    } catch (error) {
        showMessage(error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Bejelentkezés";
    }
});

// Regisztráció

registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage();

    const username = document
        .getElementById("registerUsername")
        .value.trim();

    const email = document
        .getElementById("registerEmail")
        .value.trim().toLowerCase();

    const password = document
        .getElementById("registerPassword")
        .value;

    const confirmPassword = document
        .getElementById("confirmPassword")
        .value;

    if (password !== confirmPassword) {
        showMessage("A két jelszó nem egyezik!");
        return;
    }

    if (password.length < 8) {
        showMessage(
            "A jelszónak legalább 8 karakter hosszúnak kell lennie."
        );
        return;
    }

    const button = registerForm.querySelector(
        'button[type="submit"]'
    );

    button.disabled = true;
    button.textContent = "Regisztráció...";

    try {
        const data = await apiRequest("/register", {
            username,
            email,
            password
        });

        registerForm.reset();

        // Regisztráció után bejelentkezési nézet
        changeView("login");

        // E-mail automatikus kitöltése
        document.getElementById("loginEmail").value = email;

        showMessage(
            data.message || "Sikeres regisztráció!",
            "success"
        );

    } catch (error) {
        showMessage(error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Fiók létrehozása";
    }
});

// Gombok eseményei

loginTab.addEventListener("click", () => {
    changeView("login");
});

registerTab.addEventListener("click", () => {
    changeView("register");
});

document.getElementById("toLogin").addEventListener(
    "click",
    (event) => {
        event.preventDefault();
        changeView("login");
    }
);

document.getElementById("toRegister").addEventListener(
    "click",
    (event) => {
        event.preventDefault();
        changeView("register");
    }
);
