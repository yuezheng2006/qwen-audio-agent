export function registerLocalResourceRoutes(app, { resources, toolsSupported = false }) {
  const respond = callback => (req, res) => {
    try {
      const ownerId = req.identity?.ownerId
      if (!ownerId) return res.status(401).json({ error: '需要已认证身份' })
      res.json(callback(ownerId, req))
    } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : '本机资源操作失败' }) }
  }
  app.get('/api/local-resources', respond(ownerId => ({ resources: resources.list(ownerId), readOnly: true, boundary: 'gateway-tools', toolsSupported, supportedContent: 'utf8-text', maxReadBytes: 65536 })))
  app.post('/api/local-resources', respond((ownerId, req) => ({ resource: resources.grant(ownerId, req.body), readOnly: true, boundary: 'gateway-tools' })))
  app.delete('/api/local-resources/:id', respond((ownerId, req) => resources.revoke(ownerId, req.params.id)))
}
