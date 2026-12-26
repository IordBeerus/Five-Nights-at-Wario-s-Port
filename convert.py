"""Turn your own copy of Five Nights at Wario's into one HTML file.

Usage: python convert.py five-nights-at-wario-s.zip [output.html]   (a .exe works too)
"""
import json, os, shutil, struct, subprocess, sys, tempfile, zipfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CALLS = {10, 28, 29, 31, 32}  # phone calls: long, so a fixed bitrate keeps the file smaller


def ffmpeg():
    exe = shutil.which('ffmpeg')
    if exe:
        return exe
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        sys.exit('ffmpeg is missing. Run: pip install -r requirements.txt')


def sample_rate(path):
    data = open(path, 'rb').read(4096)
    at = data.find(b'fmt ')
    return struct.unpack_from('<I', data, at + 12)[0] if data[:4] == b'RIFF' and at > 0 else 44100


def to_mp3(ff, work, sid):
    src, rate = f'{work}/snd/{sid}.bin', sample_rate(f'{work}/snd/{sid}.bin')
    rate = min((r for r in (16000, 22050, 24000, 32000, 44100, 48000) if r >= rate), default=48000)
    quality = ['-b:a', '128k'] if int(sid) in CALLS else ['-q:a', '0']
    subprocess.run([ff, '-v', 'error', '-y', '-i', src, '-ar', str(rate), '-c:a', 'libmp3lame', *quality, f'{work}/mp3/{sid}.mp3'], check=True)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    game, dest = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'FiveNightsAtWarios.html'
    ff = ffmpeg()
    with tempfile.TemporaryDirectory() as work:
        if zipfile.is_zipfile(game) and game.lower().endswith('.zip'):
            with zipfile.ZipFile(game) as z:
                exes = [i for i in z.infolist() if i.filename.lower().endswith('.exe')]
                if not exes:
                    sys.exit('No .exe found in that zip.')
                with z.open(max(exes, key=lambda i: i.file_size)) as a, open(f'{work}/game.exe', 'wb') as b:
                    shutil.copyfileobj(a, b)
            game = f'{work}/game.exe'
        print('1/3 Reading the game')
        subprocess.run([sys.executable, f'{HERE}/tools/extract.py', game, work], check=True)
        print('2/3 Converting sounds')
        os.makedirs(f'{work}/mp3')
        with open(f'{work}/game.json') as f:
            sounds = list(json.load(f)['sounds'])
        with ThreadPoolExecutor() as pool:
            list(pool.map(lambda s: to_mp3(ff, work, s), sounds))
        print('3/3 Converting images and packing')
        subprocess.run([sys.executable, f'{HERE}/tools/pack.py', work, dest], check=True)


if __name__ == '__main__':
    main()
