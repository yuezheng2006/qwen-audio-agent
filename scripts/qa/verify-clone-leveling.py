import json,wave,array,math,hashlib,sys
from pathlib import Path
p=Path(sys.argv[1] if len(sys.argv)>1 else 'output/qa/2026-10-14/clone-leveling');r=json.loads((p/'stability.json').read_text());results=[]
for c in r['cases']:
 def read(path):
  with wave.open(str(path),'rb') as w:
   fmt=(w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())
   return fmt,array.array('h',w.readframes(w.getnframes()))
 before,a=read(p/(c['name']+'-raw.wav'));after,b=read(p/(c['name']+'-clone.wav'))
 assert before==after and len(a)==len(b)
 gain=10**(c['leveling']['output']['gainDb']/20)
 error=max(abs(y-x*gain) for x,y in zip(a,b));assert error<=0.50001
 rms=20*math.log10(math.sqrt(sum((x/32768)**2 for x in b)/len(b)))
 peak=20*math.log10(max(abs(x) for x in b)/32768)
 assert abs(rms+20)<0.01 and peak<=-1+0.001
 assert hashlib.sha256(Path(c['referenceAudio']).read_bytes()).hexdigest()==c['referenceSha256']
 results.append({'name':c['name'],'sameSampleCountAndFormat':True,'maxGainRoundingErrorPcmUnits':error,'measuredRmsDb':rms,'samplePeakDb':peak,'referenceHashUnchanged':True})
(p/'paired-verification.json').write_text(json.dumps(results,indent=2)+'\n')
print('9 pairs: unchanged sample counts, constant gain within rounding, measured RMS within 0.01 dB of -20, sample peaks below -1 dBFS')
