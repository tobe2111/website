// 시험용: 관리자 로그인 표시의 서명 열쇠를 _worker.js 의 sessKey 와 같은 규칙으로 만든다. 시험 env 의 비밀값(secret)을 넣어야 한다.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
export const CODE_VERIFY = readFileSync(new URL("../static/_worker.js", import.meta.url), "utf8").match(/const ADMIN_VERIFY = "([0-9a-f]*)"/)?.[1] || "";
export const adminKey = (secret, verify = CODE_VERIFY) => createHmac("sha256", "ut-admin-sign|" + secret).update(verify).digest();
