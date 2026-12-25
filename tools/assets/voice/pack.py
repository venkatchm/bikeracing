# One file of short MP3s plus an index, so a line can be decoded on its own. usage: pack.py <wav dir> <out dir>
import sys,os,io,json,soundfile as sf
g={}; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'lines.py')).read(),g); B=b''; J={}
for id,who,e,t in g['L']:
    a,r=sf.read(f'{sys.argv[1]}/{id}.wav'); f=io.BytesIO(); sf.write(f,a,r,format='MP3',subtype='MPEG_LAYER_III',compression_level=.72); d=f.getvalue(); J[id]=[len(B),len(d),round(len(a)/r,2),who,e,t]; B+=d
open(sys.argv[2]+'/voice.bin','wb').write(B); json.dump(J,open(sys.argv[2]+'/voice.json','w'),ensure_ascii=False,separators=(',',':')); print(len(J),'lines',round(len(B)/1e6,2),'MB',round(sum(v[2] for v in J.values())),'s')
