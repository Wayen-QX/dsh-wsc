/** Bounded text read/write limit for one skill file. */
export const MAX_SKILL_TEXT_BYTES = 1024 * 1024;
/** File-tree listing bounds, guarding the panel and Host memory. */
export const MAX_SKILL_TREE_NODES = 2000;
export const MAX_SKILL_TREE_DEPTH = 6;
/** Zip import/export bounds: entry count, uncompressed bytes, uploaded bytes. */
export const MAX_SKILL_ZIP_ENTRIES = 2000;
export const MAX_SKILL_ZIP_BYTES = 20 * 1024 * 1024;
export const MAX_SKILL_ZIP_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_SKILL_ZIP_BASE64_LENGTH = Math.ceil(MAX_SKILL_ZIP_UPLOAD_BYTES / 3) * 4;
/** Whole JSON RPC body limit; larger requests are rejected before parsing. */
export const MAX_SKILL_REQUEST_BYTES = 16 * 1024 * 1024;
/** Whole skill RPC response limit, including an export's base64 body. */
export const MAX_SKILL_RESPONSE_BYTES = 32 * 1024 * 1024;
//# sourceMappingURL=skill-limits.js.map