import { NearestFilter, Scene, WebGLRenderTarget, type Camera, type WebGLRenderer } from 'three';
import { TerraceView, VIEW_W } from '../../office/render/terraceView.ts';
import { terraceLight, terraceMonthAt } from '../../office/render/terraceWeather.ts';
import type { TankLight } from './illumination.ts';

/** Use the same sky and city, Seoul clock, weather and palette as the office.
 * Allocate nothing until the camera actually reveals a window. The panorama
 * has its own small render target but shares the tank's WebGL context. */
export class WindowView {
  private readonly outlook = new TerraceView();
  private readonly sky = new Scene();
  private readonly target = new WebGLRenderTarget(1,1,{
    minFilter:NearestFilter,magFilter:NearestFilter,depthBuffer:false,generateMipmaps:false,
  });
  private last = -Infinity;
  private minutes = -1;
  private month = -1;
  private weather = '';

  constructor() { this.sky.add(this.outlook.mesh); }

  update(renderer:WebGLRenderer,camera:Camera,light:TankLight,seconds:number,aspect:number) {
    const at = Date.now(), month = terraceMonthAt(at);
    const changed = this.minutes!==light.minutes || this.month!==month || this.weather!==light.weather;
    const width = Math.max(240, Math.min(1280,Math.round(534*aspect)));
    if (!changed && this.target.width===width && seconds>=this.last && seconds-this.last<1/8) return this.target.texture;
    this.target.setSize(width,224);
    if (changed) {
      this.month=month;this.minutes=light.minutes;this.weather=light.weather;
      const tone = terraceLight(light.minutes,light.weather,at);
      this.outlook.paint(tone,light.minutes,month,light.weather,seconds,at);
    }
    this.last=seconds;
    const span = width/VIEW_W;
    this.outlook.frame(.625-span*.5,.085,span,224/300,seconds,!light.effects);
    const restore = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.sky,camera);
    renderer.setRenderTarget(restore);
    return this.target.texture;
  }

  dispose() {
    this.outlook.dispose();
    this.target.dispose();
  }
}
