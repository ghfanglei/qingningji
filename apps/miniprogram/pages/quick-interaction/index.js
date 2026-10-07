"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("../../services/cloud");
Page({
    data: { memberName: '请选择或随机一位成员', level: '', saved: false },
    selectLevel(event) { this.setData({ level: event.currentTarget.dataset.level }); },
    async save() { if (!this.data.level)
        return; await (0, cloud_1.callCommand)('interaction', { command: 'recordDirect', level: this.data.level }); this.setData({ saved: true }); },
});
