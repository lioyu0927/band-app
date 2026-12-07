import { supabaseClient } from '../config/supabase.js';
import { security } from './security.js';
import { isDbSetupError } from './mappers.js';
import { readJoinedServersMap, registerServerParticipation } from './notifications.js';

export const GLOBAL_ACCOUNT_SERVER_ID = '__global_account__';
export const GLOBAL_USERS_STORAGE_KEY = 'band_global_users';
export const GLOBAL_CURRENT_USER_KEY = 'band_global_current_user';
export const GLOBAL_MEMBERSHIPS_STORAGE_KEY = 'band_global_memberships';

const safeParse = (raw, fallback) => {
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
};

export const readGlobalUsersMap = () => {
    try {
        const parsed = safeParse(localStorage.getItem(GLOBAL_USERS_STORAGE_KEY), {});
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

export const writeGlobalUsersMap = (map) => {
    try {
        localStorage.setItem(GLOBAL_USERS_STORAGE_KEY, JSON.stringify(map || {}));
    } catch {}
};

export const readGlobalMembershipsMap = () => {
    try {
        const parsed = safeParse(localStorage.getItem(GLOBAL_MEMBERSHIPS_STORAGE_KEY), {});
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

export const writeGlobalMembershipsMap = (map) => {
    try {
        localStorage.setItem(GLOBAL_MEMBERSHIPS_STORAGE_KEY, JSON.stringify(map || {}));
    } catch {}
};

export const addLocalMembership = (accountName, serverId) => {
    const cleanName = security.clampText((accountName || '').trim(), 24);
    const sid = String(serverId || '').trim();
    if (!cleanName || !sid || sid === GLOBAL_ACCOUNT_SERVER_ID) return [];
    const map = readGlobalMembershipsMap();
    const prev = Array.isArray(map[cleanName]) ? map[cleanName].map(String) : [];
    const next = Array.from(new Set([...prev, sid]));
    map[cleanName] = next;
    writeGlobalMembershipsMap(map);
    return next;
};

export const removeLocalMembership = (accountName, serverId) => {
    const cleanName = security.clampText((accountName || '').trim(), 24);
    const sid = String(serverId || '').trim();
    if (!cleanName || !sid) return [];
    const map = readGlobalMembershipsMap();
    const prev = Array.isArray(map[cleanName]) ? map[cleanName].map(String) : [];
    const next = prev.filter(id => id !== sid);
    map[cleanName] = next;
    writeGlobalMembershipsMap(map);
    return next;
};

export const getLocalGlobalCredentials = (accountName) => {
    const cleanName = security.clampText((accountName || '').trim(), 24);
    if (!cleanName) return null;
    const map = readGlobalUsersMap();
    const rec = map[cleanName];
    if (rec && rec.salt && rec.hash) return { salt: rec.salt, hash: rec.hash };
    return null;
};

const verifyCredentialRecord = async (record, password) => {
    if (!record) return false;
    if (record.hash && record.salt) {
        const candidate = await security.hashGuestPassword(password, record.salt);
        return security.timingSafeEqual(candidate, record.hash);
    }
    if (record.password_hash && record.salt) {
        const candidate = await security.hashGuestPassword(password, record.salt);
        return security.timingSafeEqual(candidate, record.password_hash);
    }
    if (typeof record.password === 'string') {
        return security.timingSafeEqual(password, record.password);
    }
    return false;
};

// 로컬 스토리지에 산재한 기존 서버별 계정(band_s_*_guest_users)에서 해당 이름 레코드 탐색
const findLocalServerAccountRecords = (accountName) => {
    const records = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key || !key.startsWith('band_s_') || !key.endsWith('_guest_users')) continue;
            const serverId = key.slice('band_s_'.length, -'_guest_users'.length);
            const usersMap = safeParse(localStorage.getItem(key), {});
            if (usersMap && typeof usersMap === 'object' && usersMap[accountName]) {
                records.push({ serverId, record: usersMap[accountName] });
            }
        }
    } catch {}
    return records;
};

// 전역 계정 인증 (로그인 / 회원가입 + 기존 server_members 자동 연동)
export const authenticateGlobalAccount = async (rawName, password, mode = 'login') => {
    const name = security.clampText((rawName || '').trim(), 24);
    if (!name) return { error: '아이디(이름)를 입력해 주세요.' };
    if (!password || password.length < 4) return { error: '비밀번호는 4자리 이상 입력해 주세요.' };
    if (!security.allowRate('global_auth_req', 25, 60000)) {
        return { error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' };
    }

    const checkFailLimit = (msg) => {
        if (!security.allowRate(`global_auth_fail_${name}`, 6, 60000)) {
            return '비밀번호 오류가 반복되었습니다. 1분 후 다시 시도해 주세요.';
        }
        return msg || '비밀번호가 일치하지 않습니다. 비밀번호를 다시 확인해 주세요.';
    };

    let remoteGlobal = null;
    let remoteLegacyRows = [];
    let dbAvailable = Boolean(supabaseClient);
    let dbReadFailed = false;

    if (supabaseClient) {
        try {
            const { data, error } = await supabaseClient
                .from('server_members')
                .select('id, server_id, name, salt, password_hash, created_at')
                .eq('name', name);

            if (error) {
                if (isDbSetupError(error)) {
                    dbAvailable = false;
                } else {
                    dbReadFailed = true;
                }
            } else if (Array.isArray(data)) {
                for (const row of data) {
                    if (String(row.server_id) === GLOBAL_ACCOUNT_SERVER_ID) {
                        remoteGlobal = { salt: row.salt, hash: row.password_hash };
                    } else if (row.server_id) {
                        remoteLegacyRows.push(row);
                    }
                }
            }
        } catch {
            dbReadFailed = true;
        }
    }

    const localUsers = readGlobalUsersMap();
    const localGlobal = localUsers[name] || null;
    const localLegacyRecords = findLocalServerAccountRecords(name);

    const saveLocalGlobal = (salt, hash) => {
        const next = readGlobalUsersMap();
        next[name] = { salt, hash, updatedAt: Date.now(), createdAt: next[name]?.createdAt || Date.now() };
        writeGlobalUsersMap(next);
    };

    const persistRemoteGlobal = async (salt, hash) => {
        if (!dbAvailable || !supabaseClient) return;
        try {
            await supabaseClient.from('server_members').upsert([{
                id: `${GLOBAL_ACCOUNT_SERVER_ID}::${name}`,
                server_id: GLOBAL_ACCOUNT_SERVER_ID,
                name,
                salt,
                password_hash: hash
            }]);
        } catch {}
    };

    // 1) 이미 원격 전역 계정이 존재하는 경우
    if (remoteGlobal) {
        const matched = await verifyCredentialRecord(remoteGlobal, password);
        if (mode === 'signup') {
            if (!matched) {
                return { error: '이미 사용 중인 아이디입니다. 로그인 탭을 이용해 주세요.' };
            }
        } else if (!matched) {
            return { error: checkFailLimit() };
        }
        saveLocalGlobal(remoteGlobal.salt, remoteGlobal.hash);
        return {
            ok: true,
            user: { name, loggedInAt: Date.now() },
            creds: remoteGlobal,
            isNew: false
        };
    }

    // 2) 원격 전역 계정은 없지만, 기존 서버 계정(server_members)에 동일 이름이 존재하는 경우 -> 비밀번호 일치 시 자동 연동!
    if (remoteLegacyRows.length > 0) {
        let matchedRow = null;
        for (const row of remoteLegacyRows) {
            if (await verifyCredentialRecord(row, password)) {
                matchedRow = row;
                break;
            }
        }
        if (matchedRow) {
            const creds = { salt: matchedRow.salt, hash: matchedRow.password_hash };
            saveLocalGlobal(creds.salt, creds.hash);
            await persistRemoteGlobal(creds.salt, creds.hash);
            remoteLegacyRows.forEach(r => addLocalMembership(name, r.server_id));
            return {
                ok: true,
                user: { name, loggedInAt: Date.now() },
                creds,
                isNew: false,
                migrated: true
            };
        }
        return {
            error: mode === 'signup'
                ? '이미 다른 서버에서 사용 중인 아이디입니다. 기존 비밀번호로 로그인하거나 다른 아이디를 사용해 주세요.'
                : checkFailLimit('기존 서버 계정의 비밀번호와 일치하지 않습니다.')
        };
    }

    // 3) 로컬 전역 계정이 존재하는 경우 (오프라인 생성분 검증 + DB 자동 마이그레이션)
    if (localGlobal) {
        const matched = await verifyCredentialRecord(localGlobal, password);
        if (mode === 'signup') {
            if (!matched) {
                return { error: '이미 사용 중인 아이디입니다. 로그인 탭을 이용해 주세요.' };
            }
        } else if (!matched) {
            return { error: checkFailLimit() };
        }
        const salt = localGlobal.salt || security.createSalt();
        const hash = (localGlobal.hash && localGlobal.salt)
            ? localGlobal.hash
            : await security.hashGuestPassword(password, salt);
        saveLocalGlobal(salt, hash);
        if (!dbReadFailed) await persistRemoteGlobal(salt, hash);
        return {
            ok: true,
            user: { name, loggedInAt: Date.now() },
            creds: { salt, hash },
            isNew: false
        };
    }

    // 4) 로컬 기존 서버 계정이 존재하는 경우
    if (localLegacyRecords.length > 0) {
        let matchedItem = null;
        for (const item of localLegacyRecords) {
            if (await verifyCredentialRecord(item.record, password)) {
                matchedItem = item;
                break;
            }
        }
        if (matchedItem) {
            const salt = matchedItem.record.salt || security.createSalt();
            const hash = (matchedItem.record.hash && matchedItem.record.salt)
                ? matchedItem.record.hash
                : await security.hashGuestPassword(password, salt);
            saveLocalGlobal(salt, hash);
            if (!dbReadFailed) await persistRemoteGlobal(salt, hash);
            localLegacyRecords.forEach(item => addLocalMembership(name, item.serverId));
            return {
                ok: true,
                user: { name, loggedInAt: Date.now() },
                creds: { salt, hash },
                isNew: false,
                migrated: true
            };
        }
        return {
            error: mode === 'signup'
                ? '이미 사용 중인 아이디입니다. 기존 비밀번호로 로그인하거나 다른 아이디를 사용해 주세요.'
                : checkFailLimit()
        };
    }

    // 5) DB 연결 오류가 발생했고 로컬 기록도 없으면 차단
    if (dbReadFailed) {
        return { error: '서버와 연결할 수 없어 계정을 확인할 수 없습니다. 네트워크 상태를 확인 후 다시 시도해 주세요.' };
    }

    // 6) 로그인 모드에서 아예 없는 계정이면 가입 안내
    if (mode === 'login') {
        return { error: '등록되지 않은 아이디입니다. 아래 "새 계정 만들기"로 가입해 주세요.', notFound: true };
    }

    // 7) 신규 전역 계정 생성 (mode === 'signup' || mode === 'auto')
    const salt = security.createSalt();
    const hash = await security.hashGuestPassword(password, salt);
    if (dbAvailable && supabaseClient) {
        try {
            const { error } = await supabaseClient.from('server_members').insert([{
                id: `${GLOBAL_ACCOUNT_SERVER_ID}::${name}`,
                server_id: GLOBAL_ACCOUNT_SERVER_ID,
                name,
                salt,
                password_hash: hash
            }]);
            if (error && !isDbSetupError(error) && String(error.code || '') === '23505') {
                return { error: '이미 사용 중인 아이디입니다. 로그인 탭을 이용해 주세요.' };
            }
        } catch {}
    }
    saveLocalGlobal(salt, hash);
    return {
        ok: true,
        user: { name, loggedInAt: Date.now() },
        creds: { salt, hash },
        isNew: true
    };
};

// 특정 계정이 가입되어 있는 서버 ID 목록 조회 (원격 DB 우선, 미연결 시 로컬 폴백)
export const fetchAccountServerIds = async (accountName, allServers = []) => {
    const name = security.clampText((accountName || '').trim(), 24);
    if (!name) return [];

    const idSet = new Set();
    let remoteResolved = false;

    // 1) 원격 Supabase server_members 조회 (성공 시 DB를 단일 진실 공급원으로 사용해 로컬 잔여 캐시 오염 방지)
    if (supabaseClient) {
        try {
            const { data, error } = await supabaseClient
                .from('server_members')
                .select('server_id')
                .eq('name', name)
                .neq('server_id', GLOBAL_ACCOUNT_SERVER_ID);

            if (!error && Array.isArray(data)) {
                remoteResolved = true;
                data.forEach(row => {
                    if (row?.server_id && String(row.server_id) !== GLOBAL_ACCOUNT_SERVER_ID) {
                        idSet.add(String(row.server_id));
                    }
                });
            }
        } catch {}
    }

    // 2) 원격 조회 불가 시에만 로컬 캐시 폴백 사용
    if (!remoteResolved) {
        const localMemberships = readGlobalMembershipsMap();
        if (Array.isArray(localMemberships[name])) {
            localMemberships[name].forEach(id => {
                if (id && id !== GLOBAL_ACCOUNT_SERVER_ID) idSet.add(String(id));
            });
        }
        findLocalServerAccountRecords(name).forEach(item => {
            if (item.serverId) idSet.add(String(item.serverId));
        });
        const joinedMap = readJoinedServersMap();
        Object.values(joinedMap || {}).forEach(entry => {
            if (entry?.serverId && entry.userName && String(entry.userName).trim() === name) {
                idSet.add(String(entry.serverId));
            }
        });
    }

    // 3) 서버장으로 등록된 서버 포함
    (allServers || []).forEach(srv => {
        if (srv?.id && srv.ownerName && String(srv.ownerName).trim() === name) {
            idSet.add(String(srv.id));
        }
    });

    // 강퇴된 서버 제외
    const kickedServerIds = new Set();
    (allServers || []).forEach(srv => {
        if (srv?.id && Array.isArray(srv.kickedMembers) && srv.kickedMembers.includes(name)) {
            kickedServerIds.add(String(srv.id));
        }
    });

    const result = Array.from(idSet).filter(sid => !kickedServerIds.has(sid));

    // 로컬 멤버십 캐시 최신화 (원격 DB 기준과 일치)
    const nextMap = readGlobalMembershipsMap();
    nextMap[name] = result;
    writeGlobalMembershipsMap(nextMap);

    return result;
};

// 특정 서버에 현재 계정의 멤버십을 보장 (새 서버 생성 / 코드 참여 / 초대 링크 입장 시)
export const ensureServerMembership = async (server, accountName, creds = null) => {
    if (!server || !server.id) return false;
    const name = security.clampText((accountName || '').trim(), 24);
    if (!name) return false;
    const sid = String(server.id);

    // 1) 로컬 멤버십 & 서버별 현재 로그인 세션 동기화
    addLocalMembership(name, sid);
    registerServerParticipation(server, name);

    const resolvedCreds = (creds && creds.salt && creds.hash)
        ? creds
        : getLocalGlobalCredentials(name);

    try {
        localStorage.setItem(`band_s_${sid}_current_user`, JSON.stringify({ name }));
        if (resolvedCreds) {
            const guKey = `band_s_${sid}_guest_users`;
            const prevGu = safeParse(localStorage.getItem(guKey), {});
            if (!prevGu[name]) {
                localStorage.setItem(guKey, JSON.stringify({
                    ...prevGu,
                    [name]: { salt: resolvedCreds.salt, hash: resolvedCreds.hash, createdAt: Date.now() }
                }));
            }
        }
    } catch {}

    // 2) 원격 server_members에 등록 (이미 존재하면 그대로 유지)
    if (supabaseClient) {
        try {
            const { data: existing, error: selErr } = await supabaseClient
                .from('server_members')
                .select('id')
                .eq('server_id', sid)
                .eq('name', name)
                .maybeSingle();

            if (!selErr && !existing) {
                let salt = resolvedCreds?.salt || '';
                let hash = resolvedCreds?.hash || '';

                if (!salt || !hash) {
                    const { data: globalRow } = await supabaseClient
                        .from('server_members')
                        .select('salt, password_hash')
                        .eq('server_id', GLOBAL_ACCOUNT_SERVER_ID)
                        .eq('name', name)
                        .maybeSingle();
                    if (globalRow?.salt && globalRow?.password_hash) {
                        salt = globalRow.salt;
                        hash = globalRow.password_hash;
                    }
                }

                if (!salt || !hash) {
                    salt = security.createSalt();
                    hash = await security.hashGuestPassword(security.createSalt(), salt);
                }

                await supabaseClient.from('server_members').insert([{
                    id: `${sid}::${name}`,
                    server_id: sid,
                    name,
                    salt,
                    password_hash: hash
                }]);
            }
        } catch {}
    }

    return true;
};

// 서버 내부(초대 링크 진입 후)에서 게스트 로그인 시 전역 계정에도 자동 연동
export const syncGlobalAccountFromServerLogin = async (server, accountName, creds = null) => {
    const name = security.clampText((accountName || '').trim(), 24);
    if (!name) return null;

    if (creds && creds.salt && creds.hash) {
        const next = readGlobalUsersMap();
        if (!next[name]) {
            next[name] = { salt: creds.salt, hash: creds.hash, createdAt: Date.now() };
            writeGlobalUsersMap(next);
        }
        if (supabaseClient) {
            try {
                const { data: existing } = await supabaseClient
                    .from('server_members')
                    .select('id')
                    .eq('server_id', GLOBAL_ACCOUNT_SERVER_ID)
                    .eq('name', name)
                    .maybeSingle();
                if (!existing) {
                    await supabaseClient.from('server_members').insert([{
                        id: `${GLOBAL_ACCOUNT_SERVER_ID}::${name}`,
                        server_id: GLOBAL_ACCOUNT_SERVER_ID,
                        name,
                        salt: creds.salt,
                        password_hash: creds.hash
                    }]);
                }
            } catch {}
        }
    }

    if (server?.id) {
        addLocalMembership(name, server.id);
        registerServerParticipation(server, name);
    }

    return { name, loggedInAt: Date.now() };
};

// 특정 서버에서 탈퇴(나가기): 원격 server_members 삭제 + 로컬 멤버십/참여/세션 정리
export const leaveServerMembership = async (serverId, accountName) => {
    const sid = String(serverId || '').trim();
    const name = security.clampText((accountName || '').trim(), 24);
    if (!sid || !name) return { error: '잘못된 요청입니다.' };

    // 1) 로컬 멤버십 제거
    removeLocalMembership(name, sid);

    // 2) 로컬 참여 서버 알림 맵에서 제거
    try {
        const joined = readJoinedServersMap();
        if (joined && sid in joined) {
            delete joined[sid];
            localStorage.setItem('band_joined_servers', JSON.stringify(joined));
            window.dispatchEvent(new CustomEvent('band-joined-servers-updated'));
        }
    } catch {}

    // 3) 로컬 서버별 세션 및 게스트 계정 정리
    try {
        const cuRaw = localStorage.getItem(`band_s_${sid}_current_user`);
        const cu = safeParse(cuRaw, null);
        if (cu?.name === name) {
            localStorage.removeItem(`band_s_${sid}_current_user`);
        }
        const guKey = `band_s_${sid}_guest_users`;
        const gu = safeParse(localStorage.getItem(guKey), {});
        if (gu && typeof gu === 'object' && name in gu) {
            delete gu[name];
            localStorage.setItem(guKey, JSON.stringify(gu));
        }
    } catch {}

    // 4) 원격 Supabase server_members에서 해당 서버 멤버 행 삭제
    if (supabaseClient) {
        try {
            await supabaseClient
                .from('server_members')
                .delete()
                .eq('server_id', sid)
                .eq('name', name);
        } catch {}
    }

    return { ok: true };
};
