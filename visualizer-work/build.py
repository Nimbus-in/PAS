from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parent / 'Nimbus_PAS_3D_ULTRA_DTM_DSM_V12_BALANCED_PCA.html'
OUTPUT = ROOT.parent / 'Nimbus_PAS_3D_ULTRA_DTM_DSM_V13_VISUAL.html'
SCRIPT = re.compile(r'<script\b([^>]*)>(.*?)</script\s*>', re.S | re.I)

original_bytes = SOURCE.read_bytes()
original = original_bytes.decode('utf-8')
scripts = list(SCRIPT.finditer(original))
assert len(scripts) == 22, 'Unexpected source script layout'
app = (ROOT / 'app.js').read_text(encoding='utf-8')
shell = (ROOT / 'shell.html').read_text(encoding='utf-8')
assert shell.count('__ENHANCED_CSS__') == 1
shell = shell.replace('__ENHANCED_CSS__', (ROOT / 'enhanced.css').read_text(encoding='utf-8'))
markers = re.findall(r'__SCRIPT_(\d+)__', shell)
assert markers == [str(i) for i in range(len(scripts))], 'Missing or duplicate script slots'
shell = re.sub(r'__SCRIPT_(\d+)__', lambda m: app if int(m[1]) == len(scripts)-1 else scripts[int(m[1])][2], shell)
updated = list(SCRIPT.finditer(shell))
assert len(updated) == len(scripts)
for before, after in zip(scripts[:-1], updated[:-1]):
    assert (before[1], before[2]) == (after[1], after[2]), 'Embedded library or spatial data changed'

original_app = scripts[-1][2]
for start, end in [
    ('function bytesFromBase64(', 'const frustum='),
    ('async function texture(', 'function uploadTexture('),
    (' function pixel(', ' const ray='),
    (' material=new THREE.ShaderMaterial(', ' async function selectModel('),
]:
    assert original_app[original_app.index(start):original_app.index(end)] == app[app.index(start):app.index(end)], start

output_bytes = shell.encode('utf-8')
assert SOURCE.read_bytes() == original_bytes, 'Source changed during build'
OUTPUT.write_bytes(output_bytes)
# These snapshots let the dependency-free checks use the real library and metadata.
(ROOT / 'three.js').write_text(scripts[0][2], encoding='utf-8', newline='\n')
(ROOT / 'metadata.json').write_text(scripts[1][2], encoding='utf-8', newline='\n')
report = {
    'source': SOURCE.name, 'output': OUTPUT.name,
    'sourceSha256': hashlib.sha256(original_bytes).hexdigest(),
    'outputSha256': hashlib.sha256(output_bytes).hexdigest(),
    'embeddedDataBlocksUnchanged': 20, 'threeJsLibraryUnchanged': True,
    'elevationDecodingUnchanged': True, 'nativeMeshCoordinatesUnchanged': True,
    'textureSamplingUnchanged': True, 'terrainShaderUnchanged': True,
    'sourceBytes': len(original_bytes), 'outputBytes': len(output_bytes),
}
(ROOT / 'integrity-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2))
