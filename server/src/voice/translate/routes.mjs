import { speakTranslation } from './speak.mjs'

export function registerLiveTranslateRoutes(app, {
  cascadeConfig,
  createSynthesizer,
} = {}) {
  app.post('/api/translate/speak', async (req, res) => {
    try {
      const wav = await speakTranslation({
        text: req.body?.text,
        cascadeConfig,
        createSynthesizer,
      })
      if (String(req.headers.accept || '').includes('application/json')) {
        return res.json({
          status: 'ok',
          audio_base64: wav.toString('base64'),
        })
      }
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Cache-Control', 'no-store')
      res.send(wav)
    } catch (error) {
      res.status(error.status || 500).json({
        error: error.message || '朗读失败',
        error_code: error.code || 'speak_failed',
      })
    }
  })
}
