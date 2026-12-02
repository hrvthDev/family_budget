
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware.js");

const controller = require("../controllers/transactionController.js");

router.use(authMiddleware);

router.get(
    "/:familyId/transactions",
    controller.listTransactions
);

router.post(
    "/:familyId/transactions",
    controller.createTransaction
);

router.delete(
    "/:familyId/transactions/:transactionId",
    controller.deleteTransaction
);

module.exports = router;
