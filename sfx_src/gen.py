"""Generate game SFX + ambient loops with ElevenLabs sound generation.
Usage: python3 gen.py <keyfile> [name ...]   (key is read from a file, never stored here)
Raw mp3s land in sfx_src/raw/.
"""
import json, os, sys, urllib.request, concurrent.futures as cf

KEY = open(sys.argv[1]).read().strip()
ONLY = set(sys.argv[2:])
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')
os.makedirs(OUT, exist_ok=True)

NO = ', no music, no voice'
SPECS = {
    # name: (prompt, seconds, loop, prompt_influence)
    'shoot_a': ('single short sci-fi blaster shot from a fighter spacecraft cannon, tight punchy bright energy pulse, very short decay, dry' + NO, 0.5, False, 0.7),
    'shoot_b': ('one quick futuristic laser cannon zap, crisp electric pew, short and snappy, dry' + NO, 0.5, False, 0.7),
    'enemy_shot': ('enemy alien drone fires a plasma bolt, low menacing buzzing energy shot with a short descending tail' + NO, 0.8, False, 0.6),
    'explode_a': ('small spaceship drone explodes, deep punchy boom with crackling metallic debris and sparks, cinematic sci-fi' + NO, 2.5, False, 0.5),
    'explode_b': ('sci-fi drone blown apart, sharp energetic explosion, electrical crackle then low rumble tail' + NO, 2.5, False, 0.5),
    'hit': ('heavy impact on a spaceship metal hull, deep thud with metallic crunch and a short electric spark' + NO, 1.2, False, 0.6),
    'alert': ('futuristic fighter cockpit target warning, two short clean electronic beeps, UI sound' + NO, 0.8, False, 0.7),
    'collect': ('soft crystalline energy pickup chime, glassy sci-fi UI sparkle, pleasant and short' + NO, 0.8, False, 0.6),
    'whoosh': ('cinematic sci-fi transition, rising airy swoosh ending in a soft deep sub hit' + NO, 2.5, False, 0.5),
    'warp': ('spaceship plunges into a wormhole, massive rising warp drive surge, roaring distorted wind and deep rumble, intense' + NO, 5.0, False, 0.5),
    'engine_loop': ('steady deep spaceship engine hum, smooth low rumble with soft turbine whine, constant, seamless' + NO, 6.0, True, 0.5),
    'boost_loop': ('rocket thruster afterburner blast, intense constant roaring jet, seamless' + NO, 4.0, True, 0.5),
    'hole_loop': ('ominous ultra low black hole rumble, dark throbbing sub bass drone, gravitational pressure, seamless' + NO, 10.0, True, 0.5),
    # --- round 2
    'lock_on': ('fighter jet targeting computer locks on, quick rising electronic chirp ending in a confident tone, clean UI' + NO, 0.6, False, 0.7),
    'bolt_hit': ('small energy bolt striking armored metal, sharp bright spark crack with a tiny metallic ping, very short' + NO, 0.5, False, 0.7),
    'bolt_hit_b': ('laser bolt impacts a metal drone hull, crisp sizzling zap with metallic tick, very short' + NO, 0.5, False, 0.7),
    'flyby': ('plasma projectile whizzes past very close, fast doppler zip whoosh from left to right' + NO, 0.7, False, 0.6),
    'drone_flyby': ('small hostile drone zooms past the camera, fast doppler engine whoosh with a buzzing whine' + NO, 1.4, False, 0.6),
    'boost_ignite': ('spaceship afterburner ignites, sudden powerful thrust kick with rising roar, short' + NO, 1.2, False, 0.6),
    'ship_destroyed': ('player spaceship destroyed, huge violent explosion with deep sub boom, tearing metal and long rumbling debris tail, cinematic' + NO, 4.0, False, 0.5),
    'chapter_complete': ('short triumphant sci-fi success sting, warm shimmering synth swell resolving to a major chord, hopeful, cinematic, no voice', 3.0, False, 0.5),
    'beacon': ('mysterious alien signal captured, ethereal shimmering crystalline swell with a soft resonant chime, sci-fi' + NO, 2.0, False, 0.6),
    'ui_tap': ('subtle soft futuristic UI button tap, clean short digital click with a gentle tone' + NO, 0.5, False, 0.7),
    'ui_launch': ('futuristic launch confirm sound, rising digital whoosh into a deep soft engine start, sci-fi UI' + NO, 1.5, False, 0.6),
    'alarm': ('spaceship cockpit danger alarm, two urgent pulsing warning tones, clean electronic klaxon' + NO, 1.0, False, 0.7),
    'hit_b': ('spaceship hull struck by plasma, heavy crunchy impact with electrical crackle and metal groan' + NO, 1.2, False, 0.6),
    'enemy_shot_b': ('alien drone plasma cannon fires, low throaty energy blast with a quick descending whine' + NO, 0.8, False, 0.6),
    # ambient beds (sound-design textures, mixed under the procedural chords)
    'bed_menu': ('vast cinematic ambient space soundscape, slow evolving warm synth pads, hopeful, no drums, no melody, no voice', 30.0, True, 0.4),
    'bed_space': ('calm deep space ambience, airy evolving drone pads with distant shimmering tones, minimal, no drums, no voice', 30.0, True, 0.4),
    'bed_tense': ('tense dark sci-fi ambience, slow pulsing low synth drone, uneasy metallic textures, no drums, no voice', 30.0, True, 0.4),
    'bed_hole': ('ominous cosmic horror ambience, deep dissonant low drones and distant groaning, dread, no drums, no voice', 30.0, True, 0.4),
    'bed_wonder': ('awe-inspiring ambient sci-fi soundscape, bright shimmering pads and soft choir-like tones, uplifting, no drums, no voice', 30.0, True, 0.4),
}

def gen(name):
    prompt, sec, loop, pi = SPECS[name]
    body = {'text': prompt, 'duration_seconds': sec, 'prompt_influence': pi, 'model_id': 'eleven_text_to_sound_v2'}
    if loop: body['loop'] = True
    req = urllib.request.Request('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
                                 data=json.dumps(body).encode(), method='POST',
                                 headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        return name, 'ERR %s %s' % (e.code, e.read()[:300].decode(errors='replace'))
    open(os.path.join(OUT, name + '.mp3'), 'wb').write(data)
    return name, 'ok %d bytes' % len(data)

names = [n for n in SPECS if not ONLY or n in ONLY]
with cf.ThreadPoolExecutor(4) as ex:
    for name, res in ex.map(gen, names):
        print(name, res, flush=True)
