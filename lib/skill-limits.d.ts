/** Bounded text read/write limit for one skill file. */
export declare const MAX_SKILL_TEXT_BYTES: number;
/** File-tree listing bounds, guarding the panel and Host memory. */
export declare const MAX_SKILL_TREE_NODES = 2000;
export declare const MAX_SKILL_TREE_DEPTH = 6;
/** Zip import/export bounds: entry count, uncompressed bytes, uploaded bytes. */
export declare const MAX_SKILL_ZIP_ENTRIES = 2000;
export declare const MAX_SKILL_ZIP_BYTES: number;
export declare const MAX_SKILL_ZIP_UPLOAD_BYTES: number;
export declare const MAX_SKILL_ZIP_BASE64_LENGTH: number;
/** Whole JSON RPC body limit; larger requests are rejected before parsing. */
export declare const MAX_SKILL_REQUEST_BYTES: number;
/** Whole skill RPC response limit, including an export's base64 body. */
export declare const MAX_SKILL_RESPONSE_BYTES: number;
//# sourceMappingURL=skill-limits.d.ts.map