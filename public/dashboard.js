
"use strict";

// Bejelentkezés és család
const TOKEN_KEY = "familyBudgetToken";
const FAMILY_ID_KEY = "familyBudgetFamilyId";
const FAMILY_NAME_KEY = "familyBudgetFamilyName";
const THEME_KEY = "familyBudgetTheme";

const $ = (id) => document.getElementById(id);

const token = sessionStorage.getItem(TOKEN_KEY);
const familyId = sessionStorage.getItem(FAMILY_ID_KEY);

const BASE_URL = `/api/families/${encodeURIComponent(familyId || "")}`;

const MONTHS = [
    "január", "február", "március", "április",
    "május", "június", "július", "augusztus",
    "szeptember", "október", "november", "december"
];

const CATEGORY_ORDER = [
    "Bevásárlás",
    "Rezsi",
    "Lakás / hitel",
    "Közlekedés",
    "Gyerekek",
    "Egészség",
    "Szabadidő",
    "Egyéb"
];

// Állapot
let selectedMonth = new Date();
selectedMonth.setDate(1);

let categories = [];
let transactions = [];
let budgets = [];
let loadVersion = 0;

// Segédfüggvények
function formatFt(amount) {
    return new Intl.NumberFormat("hu-HU").format(
        Math.round(Number(amount) || 0)
    ) + " Ft";
}

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function monthKey(date) {
    return formatDate(date).slice(0, 7);
}

function showNotice(text, type = "error") {
    const notice = $("dashboardNotice");

    notice.textContent = text;
    notice.className = `dashboard-notice ${type}`;
    notice.hidden = !text;
}

function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(FAMILY_ID_KEY);
    sessionStorage.removeItem(FAMILY_NAME_KEY);

    window.location.replace("/auth.html");
}

// API kommunikáció
async function apiRequest(url, options = {}) {
    const headers = {
        Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY) || ""}`
    };

    if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
        method: options.method || "GET",
        headers,
        ...(options.body !== undefined
            ? { body: JSON.stringify(options.body) }
            : {})
    });

    if (response.status === 401) {
        logout();
        throw new Error("A munkamenet lejárt.");
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message || `Szerverhiba (${response.status}).`
        );
    }

    return data;
}

// Kategóriák megjelenítése a selectben
function selectCategories() {
    const selectedType = document.querySelector(
        'input[name="type"]:checked'
    ).value;

    const type = selectedType === "inc"
        ? "income"
        : "expense";

    const select = $("catSel");
    const previousId = select.value;

    const available = categories.filter(
        category => category.type === type
    );

    select.replaceChildren();

    available.forEach(category => {
        select.add(new Option(
            category.name,
            String(category.id)
        ));
    });

    if (available.some(
        category => String(category.id) === previousId
    )) {
        select.value = previousId;
    }

    $("form").querySelector(
        'button[type="submit"]'
    ).disabled = available.length === 0;
}

// Kategóriaszűrő
function renderFilters() {
    const select = $("filter");
    const previousValue = select.value;

    select.replaceChildren(
        new Option("Minden kategória", "")
    );

    categories.forEach(category => {
        const prefix = category.type === "income"
            ? "Bevétel"
            : "Kiadás";

        select.add(new Option(
            `${prefix} · ${category.name}`,
            String(category.id)
        ));
    });

    if (categories.some(
        category => String(category.id) === previousValue
    )) {
        select.value = previousValue;
    }
}

// Havi keretek megjelenítése
function renderBudgets() {
    const container = $("cats");
    container.replaceChildren();

    const expenseCategories = categories
        .filter(category => category.type === "expense")
        .sort((a, b) => {
            const aIndex = CATEGORY_ORDER.indexOf(a.name);
            const bIndex = CATEGORY_ORDER.indexOf(b.name);

            return (aIndex < 0 ? 999 : aIndex) -
                   (bIndex < 0 ? 999 : bIndex);
        });

    expenseCategories.forEach(category => {
        const spent = transactions
            .filter(item =>
                item.type === "expense" &&
                Number(item.category_id) === Number(category.id)
            )
            .reduce(
                (total, item) => total + Number(item.amount),
                0
            );

        const budget = budgets.find(
            item => Number(item.category_id) === Number(category.id)
        );

        const limit = budget
            ? Number(budget.amount)
            : 0;

        const percentage = limit > 0
            ? Math.min(100, spent / limit * 100)
            : (spent > 0 ? 100 : 0);

        const wrapper = document.createElement("div");
        wrapper.className = "cat";

        if (limit > 0 && spent > limit) {
            wrapper.classList.add("over");
        }

        const row = document.createElement("div");
        row.className = "row";

        const name = document.createElement("span");
        name.textContent = category.name;

        const info = document.createElement("span");

        const amountText = document.createElement("span");
        amountText.textContent = `${formatFt(spent)} /`;

        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "99999999999";
        input.step = "1000";
        input.value = String(limit);
        input.dataset.categoryId = String(category.id);
        input.setAttribute(
            "aria-label",
            `${category.name} havi keret`
        );

        info.append(amountText, input);
        row.append(name, info);

        const bar = document.createElement("div");
        bar.className = "bar";

        const fill = document.createElement("i");
        fill.style.width = `${percentage}%`;

        bar.append(fill);
        wrapper.append(row, bar);

        container.append(wrapper);
    });
}

// Tranzakciók megjelenítése
function renderTransactions() {
    const list = $("list");
    const categoryFilter = $("filter").value;

    list.replaceChildren();

    const filtered = transactions.filter(
        transaction =>
            !categoryFilter ||
            String(transaction.category_id) === categoryFilter
    );

    if (filtered.length === 0) {
        const empty = document.createElement("li");
        empty.className = "empty";
        empty.textContent = "Ebben a hónapban még nincs tétel.";

        list.append(empty);
        return;
    }

    filtered.forEach(transaction => {
        const item = document.createElement("li");

        const information = document.createElement("div");
        information.className = "t";

        const title = document.createElement("b");
        title.textContent =
            transaction.description ||
            transaction.category_name ||
            "Egyéb";

        const details = document.createElement("small");

        details.textContent = [
            String(transaction.transaction_date)
                .slice(5).replace("-", "."),
            transaction.category_name || "Kategória nélkül",
            transaction.username || "Felhasználó"
        ].join(" · ");

        information.append(title, details);

        const amount = document.createElement("span");

        amount.className = transaction.type === "income"
            ? "amt inc"
            : "amt exp";

        amount.textContent =
            (transaction.type === "income" ? "+" : "−") +
            formatFt(transaction.amount);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "del";
        deleteButton.dataset.id = String(transaction.id);
        deleteButton.textContent = "×";
        deleteButton.setAttribute(
            "aria-label",
            "Tétel törlése"
        );

        item.append(
            information,
            amount,
            deleteButton
        );

        list.append(item);
    });
}

// Dashboard összesítése
function render() {
    $("mlabel").textContent =
        `${selectedMonth.getFullYear()}. ${MONTHS[selectedMonth.getMonth()]}`;

    const income = transactions
        .filter(item => item.type === "income")
        .reduce(
            (total, item) => total + Number(item.amount),
            0
        );

    const expense = transactions
        .filter(item => item.type === "expense")
        .reduce(
            (total, item) => total + Number(item.amount),
            0
        );

    const balance = income - expense;

    $("inc").textContent = formatFt(income);
    $("exp").textContent = formatFt(expense);

    $("sav").textContent = formatFt(balance);
    $("sav").className = balance < 0 ? "exp" : "inc";

    $("left").textContent = formatFt(balance);
    $("left").classList.toggle("neg", balance < 0);

    const percentage = income > 0
        ? Math.min(100, expense / income * 100)
        : (expense > 0 ? 100 : 0);

    $("prog").style.width = `${percentage}%`;

    $("spentTxt").textContent =
        `Kiadva: ${formatFt(expense)} / ${formatFt(income)}`;

    $("pctTxt").textContent = income > 0
        ? `${Math.round(expense / income * 100)}% elköltve`
        : "Még nincs bevétel rögzítve";

    renderBudgets();
    renderTransactions();
}

// Havi adatok betöltése
async function loadMonth() {
    const version = ++loadVersion;
    const month = monthKey(selectedMonth);

    $("mlabel").textContent = "Betöltés...";

    try {
        const [transactionData, budgetData] = await Promise.all([
            apiRequest(
                `${BASE_URL}/transactions?month=${month}`
            ),
            apiRequest(
                `${BASE_URL}/budgets?month=${month}`
            )
        ]);

        if (version !== loadVersion) return;

        transactions = (
            transactionData.transactions || []
        ).map(item => ({
            ...item,
            amount: Number(item.amount)
        }));

        budgets = budgetData.budgets || [];

        showNotice("");
        render();

    } catch (error) {
        if (version !== loadVersion) return;

        transactions = [];
        budgets = [];

        render();
        showNotice(error.message);
    }
}

// Új tétel mentése MySQL-be
async function saveTransaction(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    const button = form.querySelector(
        'button[type="submit"]'
    );

    const amount = Number(data.amount);

    if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        !data.date ||
        !$("catSel").value
    ) {
        showNotice("Érvénytelen összeg, kategória vagy dátum.");
        return;
    }

    button.disabled = true;

    try {
        await apiRequest(`${BASE_URL}/transactions`, {
            method: "POST",
            body: {
                type: data.type === "inc"
                    ? "income"
                    : "expense",

                amount,
                categoryId: Number($("catSel").value),
                description: (data.note || "").trim(),
                transactionDate: data.date
            }
        });

        form.elements.amount.value = "";
        form.elements.note.value = "";

        selectedMonth = new Date(`${data.date}T12:00:00`);
        selectedMonth.setDate(1);

        await loadMonth();

        showNotice(
            "A tételt sikeresen mentetted.",
            "success"
        );

    } catch (error) {
        showNotice(error.message);
    } finally {
        button.disabled = false;
    }
}

// Tétel törlése
async function deleteTransaction(event) {
    const button = event.target.closest("button.del");

    if (!button) return;

    if (!confirm("Biztosan törölni szeretnéd ezt a tételt?")) {
        return;
    }

    button.disabled = true;

    try {
        await apiRequest(
            `${BASE_URL}/transactions/${button.dataset.id}`,
            { method: "DELETE" }
        );

        await loadMonth();

        showNotice("A tételt törölted.", "success");

    } catch (error) {
        button.disabled = false;
        showNotice(error.message);
    }
}

// Havi keret mentése
async function saveMonthlyBudget(event) {
    const input = event.target.closest(
        "input[data-category-id]"
    );

    if (!input) return;

    const amount = Number(input.value);

    if (
        !Number.isSafeInteger(amount) ||
        amount < 0
    ) {
        showNotice("Érvénytelen havi keret.");
        renderBudgets();
        return;
    }

    input.disabled = true;

    const month = monthKey(selectedMonth);

    try {
        await apiRequest(
            `${BASE_URL}/budgets/${input.dataset.categoryId}`,
            {
                method: "PUT",
                body: {
                    month,
                    amount
                }
            }
        );

        await loadMonth();

        showNotice("Havi keret mentve.", "success");

    } catch (error) {
        showNotice(error.message);
        renderBudgets();
    } finally {
        input.disabled = false;
    }
}

// Sötét mód
function initializeTheme() {
    const storedTheme = localStorage.getItem(THEME_KEY);

    const dark = storedTheme
        ? storedTheme === "dark"
        : matchMedia("(prefers-color-scheme: dark)").matches;

    document.documentElement.dataset.theme =
        dark ? "dark" : "light";

    $("theme").textContent = dark
        ? "Világos mód"
        : "Sötét mód";
}

// Dashboard indítása
async function initialize() {
    if (!token) {
        logout();
        return;
    }

    if (!familyId || !/^\d+$/.test(familyId)) {
        window.location.replace("/families.html");
        return;
    }

    initializeTheme();

    $("form").elements.date.value = formatDate(new Date());

    // Eseménykezelők
    $("form").addEventListener(
        "submit",
        saveTransaction
    );

    $("list").addEventListener(
        "click",
        deleteTransaction
    );

    $("cats").addEventListener(
        "change",
        saveMonthlyBudget
    );

    $("filter").addEventListener(
        "change",
        renderTransactions
    );

    document.querySelectorAll(
        'input[name="type"]'
    ).forEach(radio => {
        radio.addEventListener(
            "change",
            selectCategories
        );
    });

    $("prev").addEventListener("click", () => {
        selectedMonth.setMonth(selectedMonth.getMonth() - 1);
        loadMonth();
    });

    $("next").addEventListener("click", () => {
        selectedMonth.setMonth(selectedMonth.getMonth() + 1);
        loadMonth();
    });

    $("logoutDashboard").addEventListener(
        "click",
        logout
    );

    $("theme").addEventListener("click", () => {
        const dark =
            document.documentElement.dataset.theme !== "dark";

        document.documentElement.dataset.theme =
            dark ? "dark" : "light";

        $("theme").textContent = dark
            ? "Világos mód"
            : "Sötét mód";

        localStorage.setItem(
            THEME_KEY,
            dark ? "dark" : "light"
        );
    });

    try {
        // Családjogosultság ellenőrzése
        const [familyData, profileData] = await Promise.all([
            apiRequest("/api/families/"),
            apiRequest("/api/auth/me")
        ]);

        const family = (familyData.families || []).find(
            item => String(item.id) === String(familyId)
        );

        if (!family) {
            sessionStorage.removeItem(FAMILY_ID_KEY);
            sessionStorage.removeItem(FAMILY_NAME_KEY);

            window.location.replace("/families.html");
            return;
        }

        sessionStorage.setItem(
            FAMILY_NAME_KEY,
            family.name
        );

        $("currentFamilyLabel").textContent =
            `Család: ${family.name}`;

        $("createdBy").value =
            profileData.user?.username ||
            profileData.user?.email ||
            "Bejelentkezett felhasználó";

        const categoryData = await apiRequest(
            `${BASE_URL}/categories`
        );

        categories = Array.isArray(categoryData.categories)
            ? categoryData.categories
            : [];

        selectCategories();
        renderFilters();

        await loadMonth();

    } catch (error) {
        showNotice(error.message);

        $("form").querySelector(
            'button[type="submit"]'
        ).disabled = true;
    }
}

initialize();
