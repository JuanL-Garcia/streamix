import { expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import {render,screen,fireEvent} from '@testing-library/react'
import {MemoryRouter} from 'react-router'
import I18nProvider from '../../../i18n/I18nProvider'
import ProcessingSummary from '../components/ProcessingSummary'
import ProcessingTaskCard from '../components/ProcessingTaskCard'
import {loadProcessingQueue} from '../api/processingApi'
import type {ProcessingSummary as Summary,ProcessingItem} from '../api/processingApi'
const summary:Summary={total:5,byType:{video:1,audio:1,subtitle:1,other:2},byStatus:{pending:1,running:1,completed:1,analyzed:1,failed:1},preparation:{total:3,completed:1}}
const row:ProcessingItem={id:'job:1',sourcePublicId:'source',videoPublicId:'video',filename:'video.mp4',title:'Video',stage:'prepare_video',status:'running',attempts:1,active:true,seriesId:73,
 createdAt:'2026-10-22T10:00:00Z',updatedAt:'2026-10-22T11:00:00Z',heartbeatAt:'2026-10-22T11:00:00Z',workerSignal:'expired',
 progress:{percent:99,phase:'verifying',lastAdvanceAt:'2026-10-22T10:59:00Z',reportedAt:'2026-10-22T11:00:00Z'}}
function mount(children:React.ReactNode){return render(<MemoryRouter><I18nProvider initialLocale="es">{children}</I18nProvider></MemoryRouter>)}
it('distingue el cumplimiento de preparación del total con auxiliares',()=>{
 mount(<ProcessingSummary summary={summary}/>)
 expect(screen.getByRole('img')).toHaveAccessibleName('1 de 3 completadas')
 expect(screen.getByText('Todas las tareas · 5')).toBeVisible()
 expect(screen.getByText('Auxiliares: 2')).toBeVisible()
})
it('sin información no inventa un porcentaje',()=>{
 mount(<ProcessingSummary/>)
 expect(screen.queryByRole('img')).not.toBeInTheDocument()
 expect(screen.getByText('Resumen de procesamiento no disponible.')).toBeVisible()
})
it('verificando conserva 99 y muestra bloqueo vencido con sus fechas',async()=>{
 mount(<ProcessingTaskCard row={row} now="2026-10-22T11:01:00Z" refresh={()=>{}}/>)
 expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','99')
 expect(screen.getByText(/Verificando archivos/)).toBeVisible()
 expect(screen.getByText('Bloqueo vencido; revisar worker o recuperación')).toBeVisible()
 expect(screen.queryByText('Creada')).not.toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Opciones de tarea: Video'}))
 await userEvent.click(screen.getByRole('button',{name:'Ver detalles'}))
 expect(screen.getByText('Creada')).toBeVisible();expect(screen.getByText('Último avance')).toBeVisible()
})
it('worker activo sin avance no se presenta como fallo',()=>{
 mount(<ProcessingTaskCard row={{...row,workerSignal:'active',progress:{...row.progress!,phase:'processing'}}} now="2026-10-22T11:05:00Z" refresh={()=>{}}/>)
 expect(screen.getByText('Worker activo; sin avance reciente')).toBeVisible()
 expect(screen.queryByText('Fallido')).not.toBeInTheDocument()
})
it.each(['percent','summary','date'])('rechaza respuesta corrupta: %s',async kind=>{
 const bad=structuredClone({data:[row],summary,pagination:{page:1,limit:20,total:5,pages:1},serverTime:'2026-10-22T11:00:00Z'})
 if(kind==='percent')bad.data[0].progress!.percent=101
 if(kind==='summary')bad.summary.total=9
 if(kind==='date')bad.data[0].createdAt='not-date'
 const request=vi.fn().mockResolvedValue({status:200,data:bad})
 await expect(loadProcessingQueue(request,'es',1,new AbortController().signal)).rejects.toMatchObject({code:'INVALID_RESPONSE'})
})

it('menú cierra con Escape y devuelve el foco',async()=>{
 mount(<ProcessingTaskCard row={row} refresh={()=>{}}/>)
 const trigger=screen.getByRole('button',{name:'Opciones de tarea: Video'})
 await userEvent.click(trigger)
 expect(trigger).toHaveAttribute('aria-expanded','true')
 await userEvent.keyboard('{Escape}')
 expect(trigger).toHaveAttribute('aria-expanded','false')
 expect(trigger).toHaveFocus()
})
it('oculta una imagen rota y no presenta un error como 100 %',()=>{
 const {container}=mount(<ProcessingTaskCard row={{...row,status:'failed',active:false,image:'/thumbnail.jpg',progress:{...row.progress!,percent:100}}} refresh={()=>{}}/>)
 const image=container.querySelector('img')!
 expect(image).toHaveAttribute('src','/thumbnail.jpg')
 fireEvent.error(image)
 expect(container.querySelector('img')).toBeNull()
 expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow','100')
 expect(screen.queryByText('100%')).not.toBeInTheDocument()
})
it('filtra en servidor y conserva el resumen global',async()=>{
 const request=vi.fn().mockResolvedValue({status:200,data:{data:[{...row,status:'pending'}],summary,pagination:{page:1,limit:20,total:1,pages:1}}})
 const result=await loadProcessingQueue(request,'es',1,new AbortController().signal,'pending')
 expect(request.mock.calls[0][0]).toContain('status=pending')
 expect(result.summary?.total).toBe(5)
 expect(result.pagination.total).toBe(1)
})

it.each(['es','en'] as const)('muestra subtítulos omitidos como advertencia en %s',locale=>{
 render(<MemoryRouter><I18nProvider initialLocale={locale}><ProcessingTaskCard row={{
  ...row,status:'succeeded',active:false,stage:'prepare_subtitle',workerSignal:'none',
  warningCode:'media.subtitle_codec_unsupported',canRetry:false,
  progress:{percent:100,phase:null,lastAdvanceAt:null,reportedAt:null},
 }} refresh={()=>{}}/></I18nProvider></MemoryRouter>)
 expect(screen.getByText(locale==='es'?'Completada con advertencia':'Completed with warning')).toBeVisible()
 expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','100')
 expect(screen.getByText(/SRT\/VTT/)).toBeVisible()
 expect(screen.queryByText(locale==='es'?'Fallido':'Failed')).not.toBeInTheDocument()
})
