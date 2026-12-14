"""D1 한 문장 한도(100KB)를 넘는 INSERT 를 쪼갠다.

긴 글자값은 빈 값으로 먼저 넣고, UPDATE ... SET 열 = 열 || '조각' 으로 이어 붙인다.
붙일 줄은 나머지 열 값이 모두 같은 줄로 찾는다. 사용: python3 split-long-inserts.py 입력 출력
"""
import re, sys

LIMIT, CHUNK = 90000, 20000   # 조각은 글자 수 기준: 한글이면 3배 바이트라 넉넉히

def tokens(vals):
    out, i, n = [], 0, len(vals)
    while i < n:
        c = vals[i]
        if c in " ,\t": i += 1; continue
        if c == "'":
            j, buf = i + 1, []
            while True:
                k = vals.index("'", j)
                buf.append(vals[j:k])
                if k + 1 < n and vals[k + 1] == "'": buf.append("'"); j = k + 2; continue
                i = k + 1; break
            out.append(("s", "".join(buf)))
        else:
            m = re.match(r"[^,]+", vals[i:]); out.append(("r", m.group(0).strip())); i += m.end()
    return out

q = lambda s: "'" + s.replace("'", "''") + "'"
lit = lambda t: q(t[1]) if t[0] == "s" else t[1]

def split(line):
    m = re.match(r'INSERT INTO ("[^"]+") \(([^)]*)\) VALUES\((.*)\);\s*$', line, re.S)
    if not m: raise SystemExit("모르는 모양의 긴 줄: " + line[:80])
    table, cols = m.group(1), [c.strip() for c in m.group(2).split(",")]
    vals = tokens(m.group(3))
    assert len(vals) == len(cols), (table, len(vals), len(cols))
    big = max(range(len(vals)), key=lambda i: len(vals[i][1]) if vals[i][0] == "s" else 0)
    text = vals[big][1]
    first = [lit(v) if i != big else "''" for i, v in enumerate(vals)]
    where = " AND ".join(f"{c} IS {lit(v)}" for i, (c, v) in enumerate(zip(cols, vals)) if i != big)
    out = [f"INSERT INTO {table} ({','.join(cols)}) VALUES({','.join(first)});"]
    for s in range(0, len(text), CHUNK):
        out.append(f"UPDATE {table} SET {cols[big]} = {cols[big]} || {q(text[s:s+CHUNK])} WHERE {where};")
    return out

n = 0
with open(sys.argv[1], encoding="utf-8") as f, open(sys.argv[2], "w", encoding="utf-8") as o:
    for line in f:
        if len(line) > LIMIT and line.startswith("INSERT INTO"):
            for s in split(line): o.write(s + "\n")
            n += 1
        else: o.write(line)
print(f"긴 줄 {n}개를 쪼갰습니다", file=sys.stderr)
