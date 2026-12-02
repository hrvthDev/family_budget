
const db = require("../db/config.js");

// Pozitív adatbázis-azonosító ellenőrzése

function parseId(value) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }

    return id;
}

// Családtagság ellenőrzése

const getFamilyMembership = async (familyId, userId) => {
    const [members] = await db.execute(
        `SELECT role
         FROM family_members
         WHERE family_id = ?
           AND user_id = ?
         LIMIT 1`,
        [familyId, userId]
    );

    return members.length > 0
        ? members[0]
        : null;
};

// POST /api/families/create

const createFamily = async (req, res, next) => {
    const name =
        typeof req.body?.name === "string"
            ? req.body.name.trim()
            : "";

    if (!name || name.length > 100) {
        return res.status(400).json({
            message: "A család neve 1–100 karakter lehet."
        });
    }

    let connection;
    let transactionStarted = false;

    try {
        connection = await db.getConnection();

        await connection.beginTransaction();
        transactionStarted = true;

        // Család létrehozása

        const [result] = await connection.execute(
            `INSERT INTO families (name, created_by)
             VALUES (?, ?)`,
            [name, req.user.id]
        );

        // A létrehozó adminisztrátor lesz

        await connection.execute(
            `INSERT INTO family_members (
                family_id,
                user_id,
                role
            ) VALUES (?, ?, 'admin')`,
            [result.insertId, req.user.id]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            message: "Család sikeresen létrehozva!",
            family: {
                id: result.insertId,
                name,
                role: "admin"
            }
        });

    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Tranzakció visszavonási hiba:",
                    rollbackError
                );
            }
        }

        next(error);

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

// GET /api/families/

const listFamilies = async (req, res, next) => {
    try {
        const [families] = await db.execute(
            `SELECT
                f.id,
                f.name,
                f.created_at,
                fm.role
             FROM families f
             JOIN family_members fm
                ON fm.family_id = f.id
             WHERE fm.user_id = ?
             ORDER BY f.created_at DESC`,
            [req.user.id]
        );

        return res.status(200).json({
            families
        });

    } catch (error) {
        next(error);
    }
};

// GET /api/families/:familyId/members

const listMembers = async (req, res, next) => {
    try {
        const familyId = parseId(req.params.familyId);

        if (!familyId) {
            return res.status(400).json({
                message: "Érvénytelen családazonosító."
            });
        }

        // Csak családtag kérdezheti le a taglistát

        const membership = await getFamilyMembership(
            familyId,
            req.user.id
        );

        if (!membership) {
            return res.status(403).json({
                message: "Nem vagy tagja ennek a családnak."
            });
        }

        const [members] = await db.execute(
            `SELECT
                u.id,
                u.username,
                u.email,
                fm.role,
                fm.joined_at
             FROM family_members fm
             JOIN users u
                ON u.id = fm.user_id
             WHERE fm.family_id = ?
             ORDER BY fm.joined_at ASC`,
            [familyId]
        );

        return res.status(200).json({
            members
        });

    } catch (error) {
        next(error);
    }
};

// POST /api/families/:familyId/members

const addMember = async (req, res, next) => {
    const familyId = parseId(req.params.familyId);

    const email =
        typeof req.body?.email === "string"
            ? req.body.email.trim().toLowerCase()
            : "";

    if (!familyId) {
        return res.status(400).json({
            message: "Érvénytelen családazonosító."
        });
    }

    if (
        !email ||
        email.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return res.status(400).json({
            message: "Érvényes e-mail-cím szükséges."
        });
    }

    try {
        // Csak adminisztrátor adhat hozzá családtagot

        const membership = await getFamilyMembership(
            familyId,
            req.user.id
        );

        if (!membership || membership.role !== "admin") {
            return res.status(403).json({
                message: "Csak a család adminja adhat hozzá tagot."
            });
        }

        // Felhasználó keresése e-mail alapján

        const [users] = await db.execute(
            `SELECT id
             FROM users
             WHERE LOWER(email) = ?
             LIMIT 1`,
            [email]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "Nem található ilyen e-mail-című felhasználó."
            });
        }

        const newUserId = users[0].id;

        // Ellenőrzés, hogy a felhasználó már tag-e

        const existingMember = await getFamilyMembership(
            familyId,
            newUserId
        );

        if (existingMember) {
            return res.status(409).json({
                message: "A felhasználó már tagja ennek a családnak."
            });
        }

        // Családtag hozzáadása

        try {
            await db.execute(
                `INSERT INTO family_members (
                    family_id,
                    user_id,
                    role
                ) VALUES (?, ?, 'member')`,
                [familyId, newUserId]
            );

        } catch (error) {
            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    message: "A felhasználó már tagja ennek a családnak."
                });
            }

            throw error;
        }

        return res.status(201).json({
            message: "A családtag sikeresen hozzáadva."
        });

    } catch (error) {
        next(error);
    }
};

// DELETE /api/families/:familyId/members/:userId

const removeMember = async (req, res, next) => {
    try {
        const familyId = parseId(req.params.familyId);
        const userId = parseId(req.params.userId);

        if (!familyId || !userId) {
            return res.status(400).json({
                message: "Érvénytelen azonosító."
            });
        }

        // A kérelmező családtagságának ellenőrzése

        const membership = await getFamilyMembership(
            familyId,
            req.user.id
        );

        if (!membership) {
            return res.status(403).json({
                message: "Nem vagy tagja ennek a családnak."
            });
        }

        const isSelf = userId === Number(req.user.id);

        // Más családtagot csak admin távolíthat el

        if (!isSelf && membership.role !== "admin") {
            return res.status(403).json({
                message: "Csak admin távolíthat el másik tagot."
            });
        }

        // Ellenőrizzük, hogy a törlendő tag létezik-e

        const [targetMembers] = await db.execute(
            `SELECT role
             FROM family_members
             WHERE family_id = ?
               AND user_id = ?
             LIMIT 1`,
            [familyId, userId]
        );

        if (targetMembers.length === 0) {
            return res.status(404).json({
                message: "A családtag nem található."
            });
        }

        const targetRole = targetMembers[0].role;

        // Az utolsó admin ne hagyhassa admin nélkül a családot
        if (targetRole === "admin") {
            const [admins] = await db.execute(
                `SELECT COUNT(*) AS count
                 FROM family_members
                 WHERE family_id = ?
                   AND role = 'admin'`,
                [familyId]
            );

            if (Number(admins[0].count) <= 1) {
                return res.status(409).json({
                    message:
                        "Az utolsó adminisztrátor nem távolítható el."
                });
            }
        }

        // Családtag eltávolítása

        const [result] = await db.execute(
            `DELETE FROM family_members
             WHERE family_id = ?
               AND user_id = ?`,
            [familyId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "A családtag nem található."
            });
        }

        return res.status(200).json({
            message: isSelf
                ? "Sikeresen kiléptél a családból."
                : "Családtag sikeresen eltávolítva."
        });

    } catch (error) {
        next(error);
    }
};

// Exportálás

module.exports = {
    createFamily,
    listFamilies,
    listMembers,
    addMember,
    removeMember
};
