import { test, expect } from '@playwright/test'
for (const locale of ['es','en'] as const) {
 test('reintenta una sola pista y explica DVD sin interrumpir otras en ' + locale, async ({ page }) => {
  await page.addInitScript(locale => {
   sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'retry-fixture', expiresAt: Date.now()+3600000 }))
   localStorage.setItem('streamix.interfaceLocale', locale)
  }, locale)
  let retries = 0
  let queued = false
  const id = '11111111-1111-4111-8111-111111111111'
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
   const path = new URL(route.request().url()).pathname
   if (path === '/api/me') await route.fulfill({ json: { id: 42, email:'retry@example.test',roles:['ROLE_ADMIN'],createdAt:null, preferences:{interfaceLocale:locale,preferredAudioLocale:null,preferredSubtitleLocale:null,subtitlesEnabled:false} } })
   else if (path === '/api/admin/processing/'+id+'/retry') {
    expect(route.request().method()).toBe('POST'); retries++; queued=true
    await route.fulfill({ json:{data:{jobPublicId:'22222222-2222-4222-8222-222222222222',status:'pending'}} })
   } else if (path === '/api/admin/processing') {
    const base={sourcePublicId:'source',videoPublicId:'video',filename:'movie.mkv',updatedAt:new Date().toISOString(), attempts:1,seriesId:73}
    await route.fulfill({json:{data:[
     {...base,id:'job:'+id,title:'Texto',stage:'prepare_subtitle',status:queued?'pending':'failed',active:queued,canRetry:!queued,trackLocale:'en',trackCodec:'webvtt'},
     {...base,id:'job:dvd',title:'DVD',stage:'prepare_subtitle',status:'failed',active:false,canRetry:false,trackLocale:'es',trackCodec:'dvd_subtitle'},
     {...base,id:'job:audio',title:'Audio',stage:'prepare_audio',status:'succeeded',active:false,canRetry:false},
     {...base,id:'job:video',title:'Video',stage:'prepare_video',status:'running',active:true,canRetry:false},
    ],pagination:{page:1,limit:20,total:4,pages:1}}})
   } else await route.fulfill({status:404,json:{}})
  })
  await page.goto('/admin')
  const label=locale==='es'?'Reintentar':'Retry'
  await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'DVD',exact:true}).click()
  await page.getByRole('button',{name:locale==='es'?'Ver detalles':'View details',exact:true}).click()
  await expect(page.getByText('dvd_subtitle',{exact:false})).toBeVisible()
  await expect(page.getByText(/SRT\/VTT/)).toBeVisible()
  await page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'Texto',exact:true}).click()
  await page.getByRole('button',{name:label,exact:true}).click()
  await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0)
  await expect(page.getByRole('link',{name:'Audio',exact:true})).toBeVisible()
  await expect(page.getByRole('link',{name:'Video',exact:true})).toBeVisible()
  expect(retries).toBe(1)
 })
}

for (const locale of ['es','en'] as const) {
 test('recupera bloqueo vencido con confirmación en '+locale,async({page})=>{
  await page.addInitScript(locale=>{
   sessionStorage.setItem('streamix.authSession',JSON.stringify({version:1,token:'recover-fixture',expiresAt:Date.now()+3600000}))
   localStorage.setItem('streamix.interfaceLocale',locale)
  },locale)
  await page.setViewportSize({width:locale==='es'?390:1366,height:1000})
  const id='11111111-1111-4111-8111-111111111111'
  let recovered=false
  let writes=0
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
   const path=new URL(route.request().url()).pathname
   if(path==='/api/me')await route.fulfill({json:{id:42,email:'recover@example.test',roles:['ROLE_ADMIN'],createdAt:null,preferences:{interfaceLocale:locale,preferredAudioLocale:null,preferredSubtitleLocale:null,subtitlesEnabled:false}}})
   else if(path==='/api/admin/processing/'+id+'/recover'){
    expect(route.request().method()).toBe('POST');writes++;recovered=true
    await route.fulfill({json:{data:{jobPublicId:id,status:'retry'}}})
   }else if(path==='/api/admin/processing'){
    const base={sourcePublicId:'source',videoPublicId:'video',filename:'movie.mkv',updatedAt:new Date().toISOString(),attempts:1,seriesId:73,active:true,stage:'prepare_video'}
    await route.fulfill({json:{data:[
     {...base,id:'job:'+id,title:'Bloqueo vencido',status:recovered?'retry':'running',workerSignal:recovered?'waiting':'expired',canRecover:!recovered,canRetry:false,availableAt:recovered?'2026-10-22T12:00:00Z':null},
     {...base,id:'job:healthy',title:'Tarea sana',status:'running',workerSignal:'active',canRecover:false,canRetry:false},
    ],pagination:{page:1,limit:20,total:2,pages:1}}})
   }else await route.fulfill({status:404,json:{}})
  })
  await page.goto('/admin')
  const label=locale==='es'?'Recuperar tarea':'Recover job'
  await page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'Bloqueo vencido',exact:true}).click()
  await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(1)
  await page.getByRole('button',{name:label,exact:true}).click()
  let dialog=page.getByRole('dialog',{name:label})
  await expect(dialog).toBeVisible()
  expect(writes).toBe(0)
  await dialog.getByRole('button',{name:locale==='es'?'Cancelar':'Cancel',exact:true}).click()
  expect(writes).toBe(0)
  await page.getByRole('button',{name:label,exact:true}).click()
  dialog=page.getByRole('dialog',{name:label})
  await dialog.getByRole('button',{name:label,exact:true}).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'Bloqueo vencido',exact:true}).click()
  await page.getByRole('button',{name:locale==='es'?'Ver detalles':'View details',exact:true}).click()
  await expect(page.getByText(locale==='es'?'Próximo intento:':'Next attempt:',{exact:false})).toBeVisible()
  await expect(page.getByRole('link',{name:'Tarea sana',exact:true})).toBeVisible()
  expect(writes).toBe(1)
 })
}
