
const db = require("../db/config.js");

const {
    positiveId,
    requireFamilyMember
} = require("../lib/familyAccers.js");

const DEFAULT_CATEGORIES = {
    expense: [
        "Bevásárlás",
        "Rezsi",
        "Lakás / hitel",
        "Közlekedés",
        "Gyerekek",
        "Egészség",
        "Szabadidő",
        "Egyéb"
    ],
    income: [
        "Fizetés",
        "Családi támogatás",
        "Egyéb bevétel"
    ]
};

function parseMonth(month) {
    if (
        typeof month !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ) {
        return null;
    }

    const [year, value] = month.split("-").map(Number);

    if (year < 2000 || year > 2100) {
        return null;
    }

    return {
        year,
        month: value
    };
}

// Alapkategóriák létrehozása családonként
async function seedCategories(familyId) {
    const entries = Object.entries(DEFAULT_CATEGORIES)
        .flatMap(([type, names]) =>
            names.map(name => [familyId, name, type])
        );

    const placeholders = entries
        .map(() => "(?, ?, ?)")
        .join(", ");

    await db.execute(
        `INSERT IGNORE INTO categories
         (family_id, name, type)
         VALUES ${placeholders}`,
        entries.flat()
    );
}

// GET /api/families/:familyId/categories
const listCategories = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        await seedCategories(family.familyId);

        const [categories] = await db.execute(
            `SELECT id, name, type
             FROM categories
             WHERE family_id = ?
             ORDER BY type, name`,
            [family.familyId]
        );

        return res.json({ categories });

    } catch (error) {
        next(error);
    }
};

// GET /api/families/:familyId/budgets?month=2026-11
const listBudgets = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        const date = parseMonth(req.query.month);

        if (!date) {
            return res.status(400).json({
                message: "Érvénytelen hónap."
            });
        }

        const [budgets] = await db.execute(
            `SELECT b.category_id, b.amount
             FROM budgets b
             JOIN categories c
                ON c.id = b.category_id
                AND c.family_id = b.family_id
             WHERE b.family_id = ?
                AND b.year = ?
                AND b.month = ?
                AND c.type = 'expense'`,
            [
                family.familyId,
                date.year,
                date.month
            ]
        );

        return res.json({ budgets });

    } catch (error) {
        next(error);
    }
};

// PUT /api/families/:familyId/budgets/:categoryId
const saveBudget = async (req, res, next) => {
    try {
        const family = await requireFamilyMember(req, res);

        if (!family) return;

        const categoryId = positiveId(req.params.categoryId);
        const date = parseMonth(req.body?.month);
        const amount = Number(req.body?.amount);

        if (
            !categoryId ||
            !date ||
            !Number.isSafeInteger(amount) ||
            amount < 0 ||
            amount > 99999999999
        ) {
            return res.status(400).json({
                message: "Érvénytelen kategória, hónap vagy összeg."
            });
        }

        const [rows] = await db.execute(
            `SELECT id
             FROM categories
             WHERE id = ?
                AND family_id = ?
                AND type = 'expense'
             LIMIT 1`,
            [categoryId, family.familyId]
        );

        if (rows.length === 0) {
            return res.status(400).json({
                message: "Érvénytelen kiadási kategória."
            });
        }

        if (amount === 0) {
            // Nulla forintos keret törli a beállítást.
            await db.execute(
                `DELETE FROM budgets
                 WHERE family_id = ?
                    AND category_id = ?
                    AND year = ?
                    AND month = ?`,
                [
                    family.familyId,
                    categoryId,
                    date.year,
                    date.month
                ]
            );
        } else {
            await db.execute(
                `INSERT INTO budgets (
                    family_id,
                    category_id,
                    year,
                    month,
                    amount
                ) VALUES (?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    amount = VALUES(amount)`,
                [
                    family.familyId,
                    categoryId,
                    date.year,
                    date.month,
                    amount
                ]
            );
        }

        return res.json({
            message: "Havi keret mentve.",
            categoryId,
            amount
        });

    } catch (error) {
        next(error);
    }
};

module.exports = {
    listCategories,
    listBudgets,
    saveBudget
};
