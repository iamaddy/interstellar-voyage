import subprocess, numpy as np, glob, os
def load(p):
    raw = subprocess.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','2','-ar','44100','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2)
for p in sorted(glob.glob('raw/*.mp3')):
    x = load(p); m = x.mean(1); n=len(m); sr=44100
    rms = 20*np.log10(np.sqrt((m**2).mean())+1e-9); pk = 20*np.log10(np.abs(x).max()+1e-9)
    env = np.abs(m); thr = env.max()*0.05
    on = np.argmax(env>thr)/sr; pkt = np.argmax(env)/sr
    sp = np.abs(np.fft.rfft(m*np.hanning(n))); f = np.fft.rfftfreq(n,1/sr); cen = (sp*f).sum()/sp.sum()
    seam = np.abs(x[-1]-x[0]).max(); 
    # loop seam: rms of last 50ms vs first 50ms
    k=int(.05*sr); r1=np.sqrt((x[:k]**2).mean()); r2=np.sqrt((x[-k:]**2).mean())
    print(f"{os.path.basename(p):16s} {n/sr:5.2f}s rms{rms:6.1f} pk{pk:5.1f} onset{on:5.2f} peak@{pkt:5.2f} cen{cen:6.0f}Hz head/tail rms {r1:.3f}/{r2:.3f} jump{seam:.3f}")
