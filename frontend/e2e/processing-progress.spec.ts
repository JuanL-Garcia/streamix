import {test,expect} from '@playwright/test'
for (const [width,locale] of [[390,'es'],[768,'en'],[1366,'es']] as const) {
 test('progreso, resumen global y señales en '+width,async({page})=>{
  await page.setViewportSize({width,height:1000})
  await page.addInitScript(locale=>{
   sessionStorage.setItem('streamix.authSession',JSON.stringify({version:1,token:'progress-fixture',expiresAt:Date.now()+3600000}))
   localStorage.setItem('streamix.interfaceLocale',locale)
  },locale)
  let percent=64
  let reads=0
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
   const url=new URL(route.request().url())
   if(url.pathname==='/api/me')await route.fulfill({json:{id:42,email:'progress@example.test',roles:['ROLE_ADMIN'],createdAt:null,preferences:{interfaceLocale:locale,preferredAudioLocale:null,preferredSubtitleLocale:null,subtitlesEnabled:false}}})
   else if(url.pathname==='/api/admin/dashboard')await route.fulfill({json:{data:{totals:{users:1,titles:1,seasons:1,videos:1},distribution:[{ageRating:13,count:1}]}}})
   else if(url.pathname==='/api/admin/processing'){
    reads++
    const base={sourcePublicId:'source',videoPublicId:'video',filename:'video.mp4',updatedAt:'2026-10-22T11:00:00Z',createdAt:'2026-10-21T11:00:00Z',heartbeatAt:'2026-10-22T11:00:00Z',attempts:1,active:true,seriesId:73,stage:'prepare_video',status:'running',canRetry:false}
    const data=url.searchParams.get('page')==='2'?[]:[
     {...base,id:'job:1',title:'Avance real',workerSignal:'active',progress:{percent,phase:'processing',lastAdvanceAt:'2026-10-22T11:00:00Z',reportedAt:'2026-10-22T11:00:00Z'}},
     {...base,id:'job:2',title:'Sin señal',workerSignal:'expired',progress:{percent:null,phase:null,lastAdvanceAt:null,reportedAt:null}},
     {...base,id:'job:3',title:'Publicación',workerSignal:'active',progress:{percent:99,phase:'publishing',lastAdvanceAt:'2026-10-22T11:00:00Z',reportedAt:'2026-10-22T11:00:00Z'}},
    ]
    await route.fulfill({json:{data,pagination:{page:Number(url.searchParams.get('page')),limit:20,total:30,pages:2},serverTime:'2026-10-22T11:00:10Z',
     summary:{total:30,byType:{video:10,audio:10,subtitle:8,other:2},byStatus:{pending:10,running:5,completed:10,analyzed:2,failed:3},preparation:{total:28,completed:10}}}})
   }else await route.fulfill({status:404,json:{}})
  })
  await page.goto('/admin')
  const summary=page.getByRole('region',{name:locale==='es'?'Cumplimiento de tareas':'Task completion'})
  await expect(summary.getByRole('img')).toHaveAccessibleName(locale==='es'?'10 de 28 completadas':'10 of 28 completed')
  await expect(page.getByRole('progressbar',{name:/Avance real/})).toHaveAttribute('aria-valuenow','64')
  await expect(page.getByText(locale==='es'?'Bloqueo vencido; revisar worker o recuperación':'Lease expired; check worker or recovery')).toBeVisible()
  await expect(page.getByText(locale==='es'?/Publicando archivos/:/Publishing files/)).toBeVisible()
  percent=80
  await expect(page.getByRole('progressbar',{name:/Avance real/})).toHaveAttribute('aria-valuenow','80',{timeout:9000})
  expect(reads).toBeLessThan(5)
  await page.screenshot({path:'test-results/processing-progress-'+width+'.png',fullPage:true})
  await page.getByRole('button',{name:locale==='es'?'Siguiente':'Next',exact:true}).click()
  await expect(summary.getByRole('img')).toHaveAccessibleName(locale==='es'?'10 de 28 completadas':'10 of 28 completed')
  await expect(page.getByRole('progressbar',{name:/Avance real/})).toHaveCount(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 })
}
