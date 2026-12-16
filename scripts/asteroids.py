from pathlib import Path
import requests, time, csv, json, math, struct
root = Path('.work/asteroids')
root.mkdir(parents=True,exist_ok=True)
out = Path('public/assets/asteroids')
out.mkdir(parents=True,exist_ok=True)
numbers = [1,4,2,10,704,52,511,87,15,31,3,324,16,24,7,6,130,22,216,21]
def fetch(file,api,params):
    path=root/file
    if not path.exists():
        host='https://ssd.jpl.nasa.gov/api/' if api=='horizons' else 'https://ssd-api.jpl.nasa.gov/'
        r=requests.get(host+api+'.api',params=params,timeout=125)
        r.raise_for_status()
        d=r.json()
        if 'error' in d or 'message' in d: raise ValueError(str(d)[:400])
        path.write_bytes(r.content)
        time.sleep(0.6)
    return json.loads(path.read_bytes())
def horizons(n, *, major=False, step='8d'):
    command = str(n) if major else f'{n};'
    params=dict(format='json',COMMAND=f"'{command}'",CENTER="'500@10'",EPHEM_TYPE='VECTORS',
        REF_PLANE='ECLIPTIC',REF_SYSTEM='ICRF',VEC_TABLE='2',OUT_UNITS='KM-S',CSV_FORMAT='YES',
        START_TIME="'2024-12-01'",STOP_TIME="'2032-02-01'",STEP_SIZE=f"'{step}'",VEC_CORR='NONE')
    key = f'major-{n}-{step}' if major else str(n)
    data=fetch(key+'.json','horizons',params)['result']
    if '$$SOE' not in data: raise ValueError(data[:450])
    rows=list(csv.reader(data.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()))
    print(n,len(rows),data.split('Target body name:')[1].splitlines()[0],flush=True)
    return [[float(v) for v in row[2:8]] for row in rows]
def ephemerides():
    vectors=[horizons(n) for n in numbers]
    assert len(set(map(len,vectors)))==1
    with (out/'vectors.bin').open('wb') as f:
        for n,rows in zip(numbers,vectors):
            f.write(struct.pack('<II',n,len(rows)))
            for row in rows:
                f.write(struct.pack('<6d',*row))
def sample():
    fields='pdes,a,e,i,om,w,ma,n,epoch'
    data=fetch('sample.json','sbdb_query',{'fields':fields,'sb-class':'MBA','sb-ns':'n','limit':100030,'full-prec':'true'})
    print(data['fields'],len(data['data']),data['data'][0])
    rows=[list(map(float,row[1:])) for row in data['data'] if int(row[0]) not in numbers]
    import random
    random.Random(2025).shuffle(rows)
    with (out/'belt.bin').open('wb') as f:
        for a,e,i,node,w,M,n,epoch in rows[:100000]:
            vals=[(a-1.5)/2,e,i/90,node/360,w/360,((M+n*(2460676.5-epoch))%360)/360]
            assert all(0<=v<=1 for v in vals),vals
            f.write(struct.pack('<6H',*(round(v*65535) for v in vals)))
    (out/'overview.bin').write_bytes((out/'belt.bin').read_bytes()[:2048*12])
if __name__=='__main__':
    ephemerides()
    sample()
