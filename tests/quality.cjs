const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
 const context=await browser.newContext({permissions:['camera','microphone']});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://memo.test/**',r=>r.fulfill({path:path.resolve(__dirname,'../silent-camera-safari.html'),contentType:'text/html'}));
 await page.route(/https:\/\/(?!memo.test)/,r=>r.abort());
 await page.goto('https://memo.test/');await page.fill('#loginPw','1128');await page.click('#loginBtn');
 await page.waitForFunction(()=>db&&!document.body.classList.contains('locked'));
 const mockResults=await page.evaluate(async()=>{
  setMemoOverlay(true);showNotes();openEditor(null);$('edTitle').value='고화질 검증';captureDraft();
  const original={width:{ideal:1920},height:{ideal:1080},advanced:[{zoom:2}]},calls=[];
  const track={readyState:'live',getConstraints:()=>original,getSettings:()=>({width:3840,height:2160,frameRate:30}),getCapabilities:()=>({focusMode:['continuous'],exposureMode:['continuous'],whiteBalanceMode:['continuous']}),applyConstraints:async c=>calls.push(c)};
  stream={getVideoTracks:()=>[track]};cam.classList.add('open');
  const configured=await configureCaptureTrack('video');await configured.restore();
  const high=calls[0],restored=JSON.stringify(calls[1])===JSON.stringify(original),options=videoRecorderOptions(stream);
  // Unsupported capture constraints keep the working preview, with no upscaling.
  track.applyConstraints=async c=>{calls.push(c);if(c.width.ideal===3840)throw new DOMException('unsupported','OverconstrainedError');};
  const fallback=await configureCaptureTrack('video');const fallbackActive=fallback.active();await fallback.restore();
  // Closing while a high-resolution request is pending cannot revive the old stream.
  let release;track.applyConstraints=()=>new Promise(r=>release=r);
  const pending=configureCaptureTrack('photo');stream=null;release();const stale=await pending;const count=calls.length;await stale.restore();
  const staleSafe=!stale.active()&&calls.length===count;
  const Recorder=window.MediaRecorder,attempts=[];
  window.MediaRecorder=class {static isTypeSupported(){return true;}constructor(source,opts){attempts.push(opts);if(opts.mimeType==='video/mp4')throw new Error('unsupported encoder');this.options=opts;}};
  stream={getVideoTracks:()=>[track]};const recorder=createVideoRecorder(stream);window.MediaRecorder=Recorder;
  // Native photo output must retain its bytes and use the supported photo maximum.
  const NativePhoto=window.ImageCapture,nativeBlob=new Blob(['native-camera-original'],{type:'image/jpeg'});let photoOptions;
  window.ImageCapture=class{async getPhotoCapabilities(){return {imageWidth:{max:4032},imageHeight:{max:3024}};}async takePhoto(opts){photoOptions=opts;return nativeBlob;}};
  await capturePhoto(current);const nativePreserved=current.media[0].blob===nativeBlob;
  window.ImageCapture=NativePhoto;stream=null;cam.classList.remove('open');
  return {high,restored,options,fallbackActive,staleSafe,attempts,codec:recorder.options.mimeType,photoOptions,nativePreserved};
 });
 assert.equal(mockResults.high.width.ideal,3840);assert.equal(mockResults.high.height.ideal,2160);
 assert.equal(mockResults.high.frameRate.max,30);assert.equal(mockResults.restored,true);
 assert.equal(mockResults.options.videoBitsPerSecond>=40000000,true);assert.equal(mockResults.options.audioBitsPerSecond,192000);
 assert.equal(mockResults.fallbackActive,true);assert.equal(mockResults.staleSafe,true);
 assert.equal(mockResults.attempts[0].mimeType,'video/mp4');assert.equal(mockResults.codec,'video/webm;codecs=vp8');
 assert.equal(mockResults.attempts[1].videoBitsPerSecond,mockResults.options.videoBitsPerSecond);
 assert.deepEqual(mockResults.photoOptions,{imageWidth:4032,imageHeight:3024});assert.equal(mockResults.nativePreserved,true);
 // Capture a real decoded fake-device frame through the canvas fallback.
 await page.evaluate(()=>openCamera());await page.waitForFunction(()=>stream&&$('preview').videoWidth>0);
 const fallbackPhoto=await page.evaluate(async()=>{
  const saved=window.ImageCapture,toBlob=HTMLCanvasElement.prototype.toBlob;
  window.ImageCapture=undefined;captureQuality='standard';let encoded;
  HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){encoded={width:this.width,height:this.height,type,quality};return toBlob.call(this,callback,type,quality);};
  const track=stream.getVideoTracks()[0],before=track.getConstraints();
  try{
    await takePhoto();const blob=current.media[current.media.length-1].blob,bitmap=await createImageBitmap(blob);
    const size={width:bitmap.width,height:bitmap.height};bitmap.close();return {encoded,size,before,after:track.getConstraints()};
  }finally{window.ImageCapture=saved;HTMLCanvasElement.prototype.toBlob=toBlob;}
 });
 assert.equal(fallbackPhoto.encoded.quality,.97);assert.equal(fallbackPhoto.encoded.type,'image/jpeg');
 assert.deepEqual(fallbackPhoto.size,{width:fallbackPhoto.encoded.width,height:fallbackPhoto.encoded.height});
 assert.deepEqual(fallbackPhoto.after,fallbackPhoto.before);
 // Quality preference is a real UI action; it doesn't change a live recording.
 await page.click('#captureQuality');await page.click('#qualityHigh');
 assert.equal(await page.evaluate(()=>preferences.getItem('captureQuality')),'high');
 // System capture keeps the returned file and the note chosen when capture began.
 const noteId=await page.evaluate(()=>current.id),bytes=Buffer.from('system-camera-original-quicktime-bytes');
 await page.click('#captureQuality');const chooserPromise=page.waitForEvent('filechooser');await page.click('#useSystemVideo');const chooser=await chooserPromise;
 assert.equal(await page.evaluate(()=>stream===null),true);
 assert.equal(await page.locator('#systemVideo').getAttribute('capture'),'environment');
 await page.evaluate(()=>openEditor({id:'other-quality-note',title:'다른 메모',text:'',media:[],folderId:currentFolderId}));
 await chooser.setFiles({name:'original.mov',mimeType:'video/quicktime',buffer:bytes});
 await page.waitForFunction(id=>notes.find(n=>n.id===id).media.some(m=>m.kind==='video'),noteId);
 const result=await page.evaluate(async id=>{
  const note=notes.find(n=>n.id===id),m=note.media.find(m=>m.kind==='video');
  return {bytes:[...new Uint8Array(await m.blob.arrayBuffer())],type:m.blob.type,newNoteMedia:current.media.length};
 },noteId);
 assert.deepEqual(result.bytes,[...bytes]);assert.equal(result.type,'video/quicktime');assert.equal(result.newNoteMedia,0);
 assert.deepEqual(errors,[]);
 console.log('PASS: high-resolution constraints and restore, bitrate and codec fallback, native photo maximum, JPEG quality/frame dimensions, original system-camera File attachment');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
