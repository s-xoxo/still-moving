import csv, json, math, sys
hyg, idx_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
KO = {
 'And':'안드로메다','Ant':'공기펌프','Aps':'극락조','Aqr':'물병','Aql':'독수리','Ara':'제단','Ari':'양','Aur':'마차부',
 'Boo':'목동','Cae':'조각칼','Cam':'기린','Cnc':'게','CVn':'사냥개','CMa':'큰개','CMi':'작은개','Cap':'염소',
 'Car':'용골','Cas':'카시오페이아','Cen':'켄타우루스','Cep':'세페우스','Cet':'고래','Cha':'카멜레온','Cir':'컴퍼스',
 'Col':'비둘기','Com':'머리털','CrA':'남쪽왕관','CrB':'북쪽왕관','Crv':'까마귀','Crt':'컵','Cru':'남십자','Cyg':'백조',
 'Del':'돌고래','Dor':'황새치','Dra':'용','Equ':'조랑말','Eri':'에리다누스','For':'화로','Gem':'쌍둥이','Gru':'두루미',
 'Her':'헤르쿨레스','Hor':'시계','Hya':'바다뱀','Hyi':'물뱀','Ind':'인디언','Lac':'도마뱀','Leo':'사자','LMi':'작은사자',
 'Lep':'토끼','Lib':'천칭','Lup':'이리','Lyn':'살쾡이','Lyr':'거문고','Men':'테이블산','Mic':'현미경','Mon':'외뿔소',
 'Mus':'파리','Nor':'직각자','Oct':'팔분의','Oph':'뱀주인','Ori':'오리온','Pav':'공작','Peg':'페가수스','Per':'페르세우스',
 'Phe':'불사조','Pic':'화가','Psc':'물고기','PsA':'남쪽물고기','Pup':'고물','Pyx':'나침반','Ret':'그물','Sge':'화살',
 'Sgr':'궁수','Sco':'전갈','Scl':'조각가','Sct':'방패','Ser':'뱀','Sex':'육분의','Tau':'황소','Tel':'망원경',
 'Tri':'삼각형','TrA':'남쪽삼각형','Tuc':'큰부리새','UMa':'큰곰','UMi':'작은곰','Vel':'돛','Vir':'처녀','Vol':'날치','Vul':'여우',
}
ZODIAC = {'Ari','Tau','Gem','Cnc','Leo','Vir','Lib','Sco','Sgr','Cap','Aqr','Psc','Oph'}
sky = json.load(open(idx_path, encoding='utf-8'))
cons = []
needed = set()
for c in sky['constellations']:
    abbr = c['id'].split()[-1]
    lines = c['lines']
    for seg in lines:
        needed.update(seg)
    cons.append({'abbr': abbr, 'ko': KO.get(abbr, abbr), 'en': c['common_name'].get('native') or c['common_name']['english'], 'lines': lines})

MAG_LIMIT = 6.0
stars = {}  # hip -> record ; non-hip stars keyed by negative id
with open(hyg, encoding='utf-8', newline='') as f:
    r = csv.DictReader(f)
    for row in r:
        if row['id'] == '0':
            continue
        try:
            mag = float(row['mag'])
        except ValueError:
            continue
        hip = int(row['hip']) if row['hip'] else None
        if mag > MAG_LIMIT and (hip is None or hip not in needed):
            continue
        try:
            ci = float(row['ci']) if row['ci'] else 0.6
        except ValueError:
            ci = 0.6
        key = hip if hip is not None else -int(row['id'])
        rec = (round(float(row['ra'])*15, 4), round(float(row['dec']), 4), round(mag, 2), round(ci, 2), row['proper'] or '')
        # keep brightest if duplicate hip
        if key not in stars or rec[2] < stars[key][2]:
            stars[key] = rec

keys = sorted(stars.keys(), key=lambda k: stars[k][2])
index = {k: i for i, k in enumerate(keys)}
flat = []
names = []
for i, k in enumerate(keys):
    ra, dec, mag, ci, proper = stars[k]
    flat.extend([ra, dec, mag, ci])
    if proper and mag < 2.6:
        names.append([i, proper])

out_cons = []
missing = 0
for c in cons:
    segs = []
    for seg in c['lines']:
        s = []
        for hip in seg:
            if hip in index:
                s.append(index[hip])
            else:
                missing += 1
                if len(s) > 1:
                    segs.append(s)
                s = []
        if len(s) > 1:
            segs.append(s)
    out_cons.append({'abbr': c['abbr'], 'ko': c['ko'], 'en': c['en'], 'zodiac': c['abbr'] in ZODIAC, 'lines': segs})

json.dump({'magLimit': MAG_LIMIT, 'stars': flat, 'names': names, 'constellations': out_cons}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('stars', len(keys), 'missing hip refs', missing, 'named', len(names))
