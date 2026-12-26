from pathlib import Path
import requests
for suffix, rev in [('det','8e0f56fb2ef86b461d99cfc7ac5c137738985f61'),('rec','e5a92bcbc5cc1b494628e458d267778f0704fd7c')]:
    model = 'PP-OCRv6_medium_' + suffix
    Path(model).mkdir(exist_ok=True)
    for f in ['inference.json','inference.pdiparams','inference.yml']:
        r = requests.get(f'https://huggingface.co/PaddlePaddle/{model}/resolve/{rev}/{f}', timeout=120)
        r.raise_for_status()
        Path(model,f).write_bytes(r.content)
