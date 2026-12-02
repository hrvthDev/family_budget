
const db = require("../db/config.js");

const {
    positiveId,
    requireFamilyMember
} = require("../lib/familyAccers.js");

// Dátumellenőrzés
function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

// Havi dátumtartomány
function monthRange(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)
    ) {
        return null;
    }

    const [year, month] = value.split("-").map(Number);

    if (year < 2000 || year > 2100) {
        return null;
    }

    const next = month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, "0")}-01`;

    return {
        start: `${value}-01`,
        next
    };
}

// GET /api/families/:familyId/transactions?month=2026-11
const listTransactions = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        const range = monthRange(req.query.month);

        if (!range) {
            return res.status(400).json({
                message: "A hónap formátuma ÉÉÉÉ-HH legyen."
            });
        }

        const [transactions] = await db.execute(
            `SELECT
                t.id,
                t.family_id,
                t.user_id,
                t.category_id,
                t.type,
                t.amount,
                t.description,
                DATE_FORMAT(
                    t.transaction_date,
                    '%Y-%m-%d'
                ) AS transaction_date,
                c.name AS category_name,
                u.username
             FROM transactions t
             JOIN users u
                ON u.id = t.user_id
             LEFT JOIN categories c
                ON c.id = t.category_id
                AND c.family_id = t.family_id
             WHERE t.family_id = ?
                AND t.transaction_date >= ?
                AND t.transaction_date < ?
             ORDER BY t.transaction_date DESC, t.id DESC`,
            [family.familyId, range.start, range.next]
        );

        return res.json({ transactions });

    } catch (error) {
        next(error);
    }
};

// POST /api/families/:familyId/transactions
const createTransaction = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        const {
            type,
            amount,
            categoryId,
            description,
            transactionDate
        } = req.body || {};

        const id = positiveId(categoryId);
        const numericAmount = Number(amount);

        if (!["income", "expense"].includes(type)) {
            return res.status(400).json({
                message: "Érvénytelen tranzakciótípus."
            });
        }

        if (
            !Number.isSafeInteger(numericAmount) ||
            numericAmount < 1 ||
            numericAmount > 99999999999
        ) {
            return res.status(400).json({
                message: "Az összeg pozitív egész forintösszeg legyen."
            });
        }

        if (!id) {
            return res.status(400).json({
                message: "Válassz kategóriát."
            });
        }

        if (!isValidDate(transactionDate)) {
            return res.status(400).json({
                message: "Érvénytelen tranzakciódátum."
            });
        }

        if (
            description !== undefined &&
            typeof description !== "string"
        ) {
            return res.status(400).json({
                message: "A megjegyzés szöveg legyen."
            });
        }

        const note = (description || "").trim();

        if (note.length > 255) {
            return res.status(400).json({
                message: "A megjegyzés maximum 255 karakter lehet."
            });
        }

        // A kategória is ehhez a családhoz tartozzon.
        const [categories] = await db.execute(
            `SELECT id
             FROM categories
             WHERE id = ?
                AND family_id = ?
                AND type = ?
             LIMIT 1`,
            [id, family.familyId, type]
        );

        if (categories.length === 0) {
            return res.status(400).json({
                message: "Érvénytelen családi kategória."
            });
        }

        const [result] = await db.execute(
            `INSERT INTO transactions (
                family_id,
                user_id,
                category_id,
                amount,
                type,
                description,
                transaction_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                family.familyId,
                req.user.id,
                id,
                numericAmount,
                type,
                note || null,
                transactionDate
            ]
        );

        return res.status(201).json({
            message: "Tétel sikeresen elmentve.",
            transactionId: result.insertId
        });

    } catch (error) {
        next(error);
    }
};

// DELETE /api/families/:familyId/transactions/:transactionId
const deleteTransaction = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        const transactionId = positiveId(
            req.params.transactionId
        );

        if (!transactionId) {
            return res.status(400).json({
                message: "Érvénytelen tételazonosító."
            });
        }

        const [result] = await db.execute(
            `DELETE FROM transactions
             WHERE id = ?
                AND family_id = ?`,
            [transactionId, family.familyId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "A tétel nem található."
            });
        }

        return res.json({
            message: "Tétel sikeresen törölve."
        });

    } catch (error) {
        next(error);
    }
};

module.exports = {
    listTransactions,
    createTransaction,
    deleteTransaction
};
