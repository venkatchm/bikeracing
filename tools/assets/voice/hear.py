# Can the lines be understood? Transcribes each one with a speech recogniser and compares with the script.
import sys,os,glob,re,difflib
O=sys.argv[1]; g={}; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'lines.py')).read(),g)
from faster_whisper import WhisperModel
m=WhisperModel('small.en',device='cpu',compute_type='int8',cpu_threads=8,download_root=sys.argv[2]); f=lambda s:re.sub(r'[^a-z0-9 ]','',s.lower().replace('-',' ')).split(); tot=0;n=0
P='Commentary on a motorcycle race at Valdoro. Halvorn, Reiko, Ferrandi, Aldane, Strand, Marran, Arata, Vasko, Oduya, Hart.'
for id,who,e,t in g['L']:
    s,_=m.transcribe(f'{O}/{id}.wav',beam_size=1,initial_prompt=P,language='en'); h=' '.join(x.text for x in s); r=difflib.SequenceMatcher(None,f(t),f(h)).ratio(); tot+=r; n+=1
    if r<.8: print(round(r,2),id,'|',t,'|',h)
print('lines',n,'mean match',round(tot/n,3))
