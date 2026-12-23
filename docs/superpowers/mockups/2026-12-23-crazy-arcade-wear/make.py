# 시안 한 장 묶기: 그림 코드(page.js) + 쓰는 글자만 뽑은 Pretendard + 틀 → index.html
import base64, io, os, re, subprocess, sys
D = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/') + '/'
R = os.path.abspath(D + '../../../..').replace('\\', '/')
subprocess.run(['node', D + 'build.cjs', 'page', R, 'min'], check=True, cwd=D, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
read = lambda p: io.open(p, encoding='utf-8').read()
html, js, ts = read(D + 'template.html'), read(D + 'page.js'), read(D + 'page.ts')
assert '</script' not in js.lower()
body = re.sub(r'<style>.*?</style>', '', html, flags=re.S)
floors = '나무보도풀밭모래'
every = set(body + floors + re.sub(r'//.*|/\*.*?\*/', '', ts)) | set(map(chr, range(32, 127))) | set('‘’“”·—…')
heads = set(''.join(re.findall(r'<h[123][^>]*>(.*?)</h', html)) + ''.join(re.findall(r"name: '([^']*)'", ts))) | set('0123456789 ')
def font(name, weight, chars):
    text = ''.join(sorted(c for c in chars if ord(c) >= 32))
    io.open(D + 'chars.txt', 'w', encoding='utf-8').write(text)
    out = D + f'{name}.woff'
    subprocess.run([sys.executable, '-m', 'fontTools.subset', f'{R}/node_modules/pretendard/dist/public/static/alternative/Pretendard-{name}.ttf', '--text-file=' + D + 'chars.txt', '--flavor=woff', '--output-file=' + out, '--layout-features=kern,tnum,ccmp', '--no-hinting', '--desubroutinize'], check=True)
    raw = open(out, 'rb').read()
    print(name, len(text), '글자', len(raw) // 1024, 'KB')
    return f'@font-face{{font-family:Pretendard;font-weight:{weight};font-display:swap;src:url(data:font/woff;base64,{base64.b64encode(raw).decode()}) format("woff")}}'
faces = font('Regular', 400, every) + font('Bold', 700, every) + font('ExtraBold', 800, heads)
out = html.replace('/*FONT*/', faces).replace('/*JS*/', js.replace('\\', '\\'))
io.open(D + 'index.html', 'w', encoding='utf-8', newline='\n').write(out)
print('index.html', len(out.encode()) // 1024, 'KB | 그림 데이터', out.count('data:image'), '| 명훈', out.count('명훈'))
