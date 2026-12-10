import subprocess, numpy as np, glob, os
SR=44100; OUT='../audio'; os.makedirs(OUT,exist_ok=True)
def load(p):
    raw=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).copy()
def save(x,name,mono,br):
    ch=1 if mono else 2
    if mono: x=x.mean(1,keepdims=True)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ac',str(ch),'-ar',str(SR),'-i','-','-c:a','libmp3lame','-b:a',br,os.path.join(OUT,name+'.mp3')],input=x.astype(np.float32).tobytes(),check=True)
for p in sorted(glob.glob('raw/*.mp3')):
    name=os.path.basename(p)[:-4]; x=load(p)
    loop = name.endswith('_loop') or name.startswith('bed_')
    if not loop:
        env=np.abs(x).max(1); s=max(0,np.argmax(env>env.max()*0.02)-int(0.003*SR)); x=x[s:]
        env=np.abs(x).max(1); e=len(x)-np.argmax(env[::-1]>env.max()*0.003); x=x[:min(len(x),e+int(0.02*SR))]
        fi=int(0.003*SR); x[:fi]*=np.linspace(0,1,fi)[:,None]
        fo=min(len(x)//3,int(0.06*SR)); x[-fo:]*=np.linspace(1,0,fo)[:,None]
    if loop: x*=10**(-2.5/20)/np.abs(x).max()
    else:
        # equal loudness for one-shots: RMS over the loud part to -18 dBFS, peak capped at -1
        env=np.sqrt(np.convolve((x**2).mean(1),np.ones(441)/441,'same')); act=env>env.max()*0.1
        r=np.sqrt(((x**2).mean(1)[act]).mean()); x*=min(10**(-18/20)/r, 10**(-1/20)/np.abs(x).max())
    save(x,name,mono=not loop or name in('engine_loop','hole_loop'),br='128k' if not name.startswith('bed_') else '96k')
    print(name, round(len(x)/SR,2))
