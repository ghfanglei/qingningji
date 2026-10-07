"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("../../services/cloud");
function claimErrorMessage(error) {
    const message = String(error ?? '');
    if (/Organization, name and member number are required/i.test(message))
        return '认领服务尚未更新，请稍后重试。';
    if (/already claimed|已绑定其他微信账号|身份已被认领/i.test(message))
        return '此编号已绑定其他微信账号，请联系管理员。';
    if (/姓名不一致/i.test(message))
        return '姓名与名册不符，请联系管理员核对。';
    if (/名册中没有匹配的人员/i.test(message))
        return '名册中没有匹配的人员，请核对信息或联系管理员。';
    if (/请填写姓名和学号或工号/i.test(message))
        return '请填写姓名和学号或工号。';
    return '认领暂时未完成，请稍后重试或联系管理员。';
}
Component({
    properties: { visible: { type: Boolean, value: false }, context: { type: String, value: '签到' } },
    data: { name: '', memberNo: '', submitting: false, error: '' },
    methods: {
        onInput(event) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value, error: '' }); },
        close() { if (!this.data.submitting)
            this.triggerEvent('close'); },
        stop() { },
        async submit() {
            const name = this.data.name.trim();
            const memberNo = this.data.memberNo.trim();
            if (!name || !memberNo)
                return this.setData({ error: '请填写姓名和学号或工号。' });
            this.setData({ submitting: true, error: '' });
            try {
                await (0, cloud_1.callCommand)('identity', { command: 'claimMember', name, memberNo });
                this.setData({ name: '', memberNo: '' });
                this.triggerEvent('claimed');
            }
            catch (error) {
                this.setData({ error: claimErrorMessage(error) });
            }
            finally {
                this.setData({ submitting: false });
            }
        },
    },
});
