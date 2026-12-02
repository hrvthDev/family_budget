
const db = require("../db/config.js");

function positiveId(value) {
    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;
}

const requireFamilyMember = async (req, res) => {
    const familyId = positiveId(req.params.familyId);

    if (!familyId) {
        res.status(400).json({
            message: "Érvénytelen családazonosító."
        });

        return null;
    }

    const [members] = await db.execute(
        `SELECT role
         FROM family_members
         WHERE family_id = ?
         AND user_id = ?
         LIMIT 1`,
        [familyId, req.user.id]
    );

    if (members.length === 0) {
        res.status(403).json({
            message: "Nincs hozzáférésed ehhez a családhoz."
        });

        return null;
    }

    return {
        familyId,
        role: members[0].role
    };
};

module.exports = {
    positiveId,
    requireFamilyMember
};
