import {bounds} from './relief';

// The layer name records a nominal design width, not a measurement on the ground.
export function canalWidth(layer:string){
 const match=layer.match(/[（(]\s*(\d+(?:\.\d+)?)\s*(?:m|米)\s*[)）]/i);
 return match&&Number(match[1])>0?Number(match[1]):null;
}
export type LocalPhoto={url:string;extent:[number,number,number,number];spacing:string};
export async function readPhoto(file:File):Promise<LocalPhoto>{
 const {fromBlob}=await import('geotiff');
 const raster=await (await fromBlob(file)).getImage();
 const w=raster.getWidth(),h=raster.getHeight(),keys=raster.getGeoKeys(),dir=raster.getFileDirectory();
 if(w>4096||h>4096)throw Error('请先裁剪至单边不超过 4096 像素。');
 if(keys?.GeographicTypeGeoKey!==4326||keys.ProjectedCSTypeGeoKey||keys.GTRasterTypeGeoKey===2||dir.hasTag('ModelTransformation')||!dir.hasTag('ModelPixelScale')||!dir.hasTag('ModelTiepoint'))throw Error('请使用北向上、像元面配准的 WGS84 经纬度影像（EPSG:4326）。');
 const [dx,dy]=raster.getResolution();
 const extent=raster.getBoundingBox() as LocalPhoto['extent'];
 if(!extent.every(Number.isFinite)||!(dx>0&&dy<0)||extent[0]>=bounds[2]||extent[2]<=bounds[0]||extent[1]>=bounds[3]||extent[3]<=bounds[1])throw Error('影像未覆盖农场样区或坐标异常。');
 if(raster.getSamplesPerPixel()!==3||[0,1,2].some(i=>raster.getBitsPerSample(i)!==8)||dir.getValue('PhotometricInterpretation')!==2)throw Error('请使用三通道 8 位 RGB 正射影像。');
 const pixels=await raster.readRGB({interleave:true});
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d')!,frame=ctx.createImageData(w,h);
 for(let i=0,j=0;i<pixels.length;i+=3,j+=4){
  frame.data[j]=pixels[i];frame.data[j+1]=pixels[i+1];frame.data[j+2]=pixels[i+2];frame.data[j+3]=255;
 }
 ctx.putImageData(frame,0,0);
 const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('影像转换失败'))));
 return {extent,url:URL.createObjectURL(png),spacing:(dx*111320*Math.cos((extent[1]+extent[3])*Math.PI/360)).toFixed(2)+' × '+(-dy*110900).toFixed(2)+' 米/像元'};
}
