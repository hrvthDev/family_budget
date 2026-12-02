
"use strict";

const API_BASE = "/api/families";

const TOKEN_KEY = "familyBudgetToken";
const FAMILY_ID_KEY = "familyBudgetFamilyId";
const FAMILY_NAME_KEY = "familyBudgetFamilyName";

const LOGIN_URL = "/index.html";
const DASHBOARD_URL = "/dashboard.html";

const $ = (id) => document.getElementById(id);

let families = [];
let selectedFamilyId = null;
let members = [];

function showNotice(text, type = "error") {
    const notice = $("notice");

    notice.textContent = text;
    notice.className = `notice ${type}`;
    notice.hidden = !text;
}

function endSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(FAMILY_ID_KEY);
    sessionStorage.removeItem(FAMILY_NAME_KEY);

    window.location.replace(LOGIN_URL);
}

// API-kérések JWT-vel
async function request(endpoint, { method = "GET", body } = {}) {
    const token = sessionStorage.getItem(TOKEN_KEY);

    if (!token) {
        endSession();
        throw new Error("Bejelentkezés szükséges.");
    }

    let response;

    try {
        response = await fetch(`${API_BASE}${endpoint}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body !== undefined
                    ? { "Content-Type": "application/json" }
                    : {})
            },
            ...(body !== undefined
                ? { body: JSON.stringify(body) }
                : {})
        });
    } catch {
        throw new Error("Nem érhető el a szerver.");
    }

    if (response.status === 401) {
        endSession();
        throw new Error("A munkamenet lejárt.");
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Szerverhiba történt.");
    }

    return data;
}

function getSelectedFamily() {
    return families.find(
        family => String(family.id) === String(selectedFamilyId)
    );
}

// Családválasztó frissítése
function renderFamilySelector() {
    const select = $("familySelect");
    select.replaceChildren();

    families.forEach(family => {
        select.add(new Option(family.name, String(family.id)));
    });

    select.disabled = families.length === 0;

    if (!families.length) {
        select.add(new Option("Még nincs családod", ""));
    } else {
        select.value = String(selectedFamilyId);
    }

    const family = getSelectedFamily();

    $("currentFamily").hidden = !family;
    $("dashboardBtn").disabled = !family;
    $("addMemberForm").hidden =
        !family || family.role !== "admin";

    if (family) {
        $("selectedFamilyName").textContent = family.name;

        $("selectedFamilyRole").textContent =
            family.role === "admin"
                ? "Adminisztrátor"
                : "Családtag";

        $("membersDescription").textContent =
            `${family.name} tagjai`;

        sessionStorage.setItem(
            FAMILY_ID_KEY,
            String(family.id)
        );

        sessionStorage.setItem(
            FAMILY_NAME_KEY,
            family.name
        );
    } else {
        sessionStorage.removeItem(FAMILY_ID_KEY);
        sessionStorage.removeItem(FAMILY_NAME_KEY);

        $("membersDescription").textContent =
            "Először válassz vagy hozz létre egy családot.";
    }
}

// Családtagok megjelenítése
function renderMembers() {
    const list = $("membersList");
    const family = getSelectedFamily();

    list.replaceChildren();
    $("memberCount").textContent = `${members.length} fő`;

    if (!family || members.length === 0) {
        const empty = document.createElement("li");

        empty.textContent = family
            ? "Nincs megjeleníthető családtag."
            : "Nincs kiválasztott család.";

        list.append(empty);
        return;
    }

    members.forEach(member => {
        const item = document.createElement("li");
        item.className = "member";

        const info = document.createElement("div");

        const username = document.createElement("strong");
        username.textContent = member.username;

        const email = document.createElement("small");
        email.textContent = member.email;

        info.append(username, email);
        item.append(info);

        const role = document.createElement("span");
        role.textContent = member.role === "admin"
            ? "Admin"
            : "Tag";

        item.append(role);

        if (
            family.role === "admin" &&
            member.role !== "admin"
        ) {
            const removeButton = document.createElement("button");

            removeButton.type = "button";
            removeButton.className = "button danger";
            removeButton.textContent = "Eltávolítás";

            removeButton.addEventListener("click", () => {
                removeMember(member);
            });

            item.append(removeButton);
        }

        list.append(item);
    });
}

// Tagok betöltése
async function loadMembers() {
    const family = getSelectedFamily();

    if (!family) {
        members = [];
        renderMembers();
        return;
    }

    const requestedId = family.id;

    try {
        const data = await request(
            `/${requestedId}/members`
        );

        if (
            String(selectedFamilyId) !== String(requestedId)
        ) {
            return;
        }

        members = Array.isArray(data.members)
            ? data.members
            : [];

        renderMembers();

    } catch (error) {
        if (
            String(selectedFamilyId) !== String(requestedId)
        ) {
            return;
        }

        members = [];
        renderMembers();
        showNotice(error.message);
    }
}

// Család kiválasztása
async function selectFamily(familyId) {
    selectedFamilyId = familyId;
    members = [];

    renderFamilySelector();
    renderMembers();

    await loadMembers();
}

// Saját családok lekérése
async function loadFamilies(preferredId = null) {
    const data = await request("/");

    families = Array.isArray(data.families)
        ? data.families
        : [];

    const storedId = preferredId ??
        sessionStorage.getItem(FAMILY_ID_KEY);

    const selected = families.find(
        family => String(family.id) === String(storedId)
    );

    await selectFamily(
        selected ? selected.id : (families[0]?.id ?? null)
    );
}

// Tag eltávolítása
async function removeMember(member) {
    const family = getSelectedFamily();

    if (!family || family.role !== "admin") return;

    const confirmed = confirm(
        `Biztosan eltávolítod ${member.username} nevű tagot?`
    );

    if (!confirmed) return;

    try {
        await request(
            `/${family.id}/members/${member.id}`,
            { method: "DELETE" }
        );

        showNotice("Családtag eltávolítva.", "success");
        await loadMembers();

    } catch (error) {
        showNotice(error.message);
    }
}

// Családváltás
$("familySelect").addEventListener("change", async (event) => {
    showNotice("");
    await selectFamily(event.target.value);
});

// Új család létrehozása
$("createFamilyForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("familyName").value.trim();

    if (!name || name.length > 100) {
        showNotice("A család neve 1–100 karakter lehet.");
        return;
    }

    const button = event.currentTarget.querySelector(
        'button[type="submit"]'
    );

    button.disabled = true;

    try {
        const data = await request("/create", {
            method: "POST",
            body: { name }
        });

        $("createFamilyForm").reset();

        await loadFamilies(data.family.id);

        showNotice(
            data.message || "Család sikeresen létrehozva!",
            "success"
        );

    } catch (error) {
        showNotice(error.message);
    } finally {
        button.disabled = false;
    }
});

// Tag hozzáadása
$("addMemberForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const family = getSelectedFamily();

    if (!family || family.role !== "admin") return;

    const email = $("memberEmail").value.trim().toLowerCase();

    const button = event.currentTarget.querySelector(
        'button[type="submit"]'
    );

    button.disabled = true;

    try {
        const data = await request(
            `/${family.id}/members`,
            {
                method: "POST",
                body: { email }
            }
        );

        $("addMemberForm").reset();
        await loadMembers();

        showNotice(
            data.message || "Családtag hozzáadva.",
            "success"
        );

    } catch (error) {
        showNotice(error.message);
    } finally {
        button.disabled = false;
    }
});

// Dashboard megnyitása
$("dashboardBtn").addEventListener("click", () => {
    if (getSelectedFamily()) {
        window.location.href = DASHBOARD_URL;
    }
});

// Kijelentkezés
$("logoutBtn").addEventListener("click", endSession);

// Inicializálás
async function initialize() {
    if (!sessionStorage.getItem(TOKEN_KEY)) {
        endSession();
        return;
    }

    try {
        await loadFamilies();

        const token = sessionStorage.getItem(TOKEN_KEY);

        const response = await fetch("/api/auth/me", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (response.ok) {
            const { user } = await response.json();

            $("profileName").textContent =
                user?.username || user?.email || "";
        }

    } catch (error) {
        showNotice(error.message);
    }
}

initialize();
