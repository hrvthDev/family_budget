
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware.js");

const controller = require("../controllers/budgetController.js");

router.use(authMiddleware);

// Kategóriák lekérése
router.get(
    "/:familyId/categories",
    controller.listCategories
);

// Havi keretek lekérése
router.get(
    "/:familyId/budgets",
    controller.listBudgets
);

// Havi keret mentése
router.put(
    "/:familyId/budgets/:categoryId",
    controller.saveBudget
);

module.exports = router;
