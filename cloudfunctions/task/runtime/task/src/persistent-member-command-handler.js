"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentTaskMemberCommandHandler = createPersistentTaskMemberCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function stringField(input, name, required = true) {
    const value = input[name];
    if (typeof value === 'string')
        return value;
    if (!required)
        return '';
    throw new Error(`${name} is required.`);
}
function fileIdsFrom(input) {
    if (input.fileIds === undefined)
        return [];
    if (!Array.isArray(input.fileIds) || input.fileIds.some((item) => typeof item !== 'string')) {
        throw new Error('fileIds must be a list of file identifiers.');
    }
    return [...input.fileIds];
}
function createPersistentTaskMemberCommandHandler(options) {
    function authorizeMember(context) {
        (0, authorize_ts_1.authorize)({
            userId: context.userId,
            organizationId: context.organizationId,
            on: options.now().toISOString().slice(0, 10),
            grants: context.grants,
        });
    }
    return {
        async handle(request) {
            authorizeMember(request.context);
            switch (request.command) {
                case 'task.submit':
                    return options.service.submit({
                        taskId: stringField(request.input, 'taskId'),
                        content: stringField(request.input, 'content', false),
                        link: stringField(request.input, 'link', false) || undefined,
                        fileIds: fileIdsFrom(request.input),
                        memberProfileId: request.context.memberProfileId,
                    });
                case 'task.mine':
                    return options.service.listForMember({ memberProfileId: request.context.memberProfileId });
                case 'task.attachment-url': {
                    const fileId = stringField(request.input, 'fileId');
                    const mine = await options.service.listForMember({ memberProfileId: request.context.memberProfileId });
                    if (!mine.some((task) => task.attachmentFileIds?.includes(fileId)))
                        throw new Error('Task attachment is not assigned to this member.');
                    if (!options.getTempFileURL)
                        throw new Error('File service is unavailable.');
                    const result = await options.getTempFileURL({ fileList: [fileId] });
                    return { url: result.fileList[0]?.tempFileURL ?? '' };
                }
                default:
                    throw new Error('Task member command is not supported.');
            }
        },
    };
}
