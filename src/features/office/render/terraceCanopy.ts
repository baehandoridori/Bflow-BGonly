import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry } from 'three';
import type { TerraceTone } from './terraceSky.js';

// 아랫잎, 겉잎 두 색, 볕을 받은 윗잎. 같은 길에서도 나무마다 두 번째 색이 다르다.
const palettes = {
  bud: ['#526f57','#869552','#96ab60','#bec875'],
  bloom: ['#8b6669','#d39398','#e3a8ac','#ffdbca'],
  green: ['#365a51','#527969','#598363','#88a474'],
  red: ['#794742','#b5623b','#d78938','#edb657'],
  cold: ['#424952','#586462','#637068','#8c9681'],
  snow: ['#4a5364','#65758a','#a3b5c9','#e2ecf4'],
};

/** 고정 날씨에서도 꽃비와 낙엽의 색을 맞춘다. 서울의 달은 0부터 센다. */
export function terraceLeaves(month: number, tone: Pick<TerraceTone,'snow'|'fall'>): readonly string[] {
  if (tone.snow) return palettes.snow;
  if (tone.fall === 1) return palettes.bloom;
  if (tone.fall === 2) return palettes.red;
  if (month === 3) return palettes.bloom;
  if (month === 2 || month === 4) return palettes.bud;
  if (month === 9 || month === 10) return palettes.red;
  if (month === 11 || month < 2) return palettes.cold;
  return palettes.green;
}

/** 네모난 잎 상자 대신, 크고 작은 가지 끝을 모아 윤곽을 낸다. 모든 가로수가 한 벌을 공유한다. */
export function terraceCrown(): BufferGeometry {
  const bud = new IcosahedronGeometry(1, 0);
  const vertex = bud.getAttribute('position');
  const layers: number[][] = [[], [], [], []];
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4, reach = k < 8 ? .39 : k < 12 ? .25 : .04;
    const cx = Math.cos(a)*reach, cz = Math.sin(a)*reach;
    const cy = k < 8 ? -.27 + .12*Math.sin(a*3) : k < 12 ? .07 + .09*Math.sin(a*3) : .32;
    const size = .32 + .08*Math.cos(3.3*k);
    for (let j = 0; j < vertex.count; j += 3) {
      const slope = (vertex.getY(j) + vertex.getY(j+1) + vertex.getY(j+2))/3;
      const color = slope + cy*.9;
      const out = layers[color > .72 ? 3 : color < -.21 ? 0 : 1 + k%2];
      for (let i = j; i < j+3; i++) {
        out.push(cx + vertex.getX(i)*size, cy + vertex.getY(i)*size*1.21, cz + vertex.getZ(i)*size);
      }
    }
  }
  bud.dispose();
  const geo = new BufferGeometry();
  let start = 0;
  layers.forEach((data, index) => {
    geo.addGroup(start, data.length / 3, index);
    start += data.length / 3;
  });
  geo.setAttribute('position', new Float32BufferAttribute(layers.flat(),3));
  geo.computeVertexNormals();
  return geo;
}
