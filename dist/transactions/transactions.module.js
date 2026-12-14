"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionsModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const transactions_service_1 = require("./transactions.service");
const transactions_controller_1 = require("./transactions.controller");
const transaction_entity_1 = require("./entities/transaction.entity");
const card_entity_1 = require("../cards/entities/card.entity");
const wallet_entity_1 = require("../wallets/entities/wallet.entity");
const crypto_service_1 = require("./crypto.service");
const encryption_service_1 = require("./encryption.service");
let TransactionsModule = class TransactionsModule {
};
exports.TransactionsModule = TransactionsModule;
exports.TransactionsModule = TransactionsModule = __decorate([
    (0, common_1.Module)({
        imports: [typeorm_1.TypeOrmModule.forFeature([transaction_entity_1.Transaction, card_entity_1.Card, wallet_entity_1.Wallet])],
        controllers: [transactions_controller_1.TransactionsController],
        providers: [transactions_service_1.TransactionsService, crypto_service_1.TagCryptoService, encryption_service_1.BackendEncryptionService],
        exports: [transactions_service_1.TransactionsService, crypto_service_1.TagCryptoService, encryption_service_1.BackendEncryptionService],
    })
], TransactionsModule);
//# sourceMappingURL=transactions.module.js.map