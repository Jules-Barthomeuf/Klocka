// Le regard (18 déc. 2026, Jules seul) : la caméra du Mac, lue par Vision (Apple, sur l'ordi, rien ne sort), dit
// deux ou trois fois par seconde s'il y a un visage devant l'écran, où pointe la tête et si les yeux sont ouverts.
// hote.mjs le lance quand la caméra est allumée dans l'extension et l'arrête quand elle est coupée.
// Une ligne JSON par mesure sur la sortie :
//   {"visage":true,"lacet":0.04,"tangage":0.62,"yeux":0.31}  ou  {"visage":false}  ou  {"erreur":"..."}
// lacet : le nez à gauche ou à droite du milieu des yeux, tangage : le nez sous les yeux, tous deux en écarts entre
// les yeux (la tête tournée ou baissée les fait bouger) ; yeux : hauteur sur largeur de l'œil (fermé : presque 0).
// Ce que veut dire « regarder l'écran » se décide dans presence.js, avec le réglage fait par Jules.
// Compilé par installer.sh dans une petite app, Regard.app : macOS donne la caméra à une app, pas au programme qu'un
// navigateur lance (Firefox ne transmet pas sa permission). hote.mjs l'ouvre par `open` en reliant entrée et sortie.
import AVFoundation
import Foundation
import Vision

setvbuf(stdout, nil, _IOLBF, 0)

func ecrire(_ objet: [String: Any]) {
  if let d = try? JSONSerialization.data(withJSONObject: objet), let s = String(data: d, encoding: .utf8) {
    print(s)
  }
}

func arrondi(_ x: Double) -> Double { (x * 1000).rounded() / 1000 }

func centre(_ pts: [CGPoint]) -> CGPoint {
  let n = CGFloat(max(pts.count, 1))
  return CGPoint(x: pts.reduce(0) { $0 + $1.x } / n, y: pts.reduce(0) { $0 + $1.y } / n)
}

final class Oeil: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  let file = DispatchQueue(label: "regard")
  var derniere = Date.distantPast

  func demarrer() -> String? {
    guard let camera = AVCaptureDevice.default(for: .video) else { return "Aucune caméra trouvée" }
    guard let entree = try? AVCaptureDeviceInput(device: camera) else { return "La caméra ne s'ouvre pas" }
    session.beginConfiguration()
    if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
    guard session.canAddInput(entree) else { return "La caméra est prise" }
    session.addInput(entree)
    let sortie = AVCaptureVideoDataOutput()
    sortie.alwaysDiscardsLateVideoFrames = true
    sortie.setSampleBufferDelegate(self, queue: file)
    guard session.canAddOutput(sortie) else { return "La caméra ne donne pas d'image" }
    session.addOutput(sortie)
    session.commitConfiguration()
    session.startRunning()
    return nil
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sb: CMSampleBuffer, from connection: AVCaptureConnection) {
    let maintenant = Date()
    if maintenant.timeIntervalSince(derniere) < 0.4 { return }
    derniere = maintenant
    guard let image = CMSampleBufferGetImageBuffer(sb) else { return }
    let taille = CGSize(width: CVPixelBufferGetWidth(image), height: CVPixelBufferGetHeight(image))
    let demande = VNDetectFaceLandmarksRequest()
    try? VNImageRequestHandler(cvPixelBuffer: image, orientation: .up, options: [:]).perform([demande])
    // Le plus grand visage : celui de Jules, pas quelqu'un qui passe derrière.
    guard
      let visage = (demande.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width }),
      let reperes = visage.landmarks,
      let oeilG = reperes.leftEye?.pointsInImage(imageSize: taille), oeilG.count >= 4,
      let oeilD = reperes.rightEye?.pointsInImage(imageSize: taille), oeilD.count >= 4,
      let nez = reperes.nose?.pointsInImage(imageSize: taille), !nez.isEmpty
    else {
      ecrire(["visage": false])
      return
    }
    // On remet la ligne des yeux à l'horizontale : pencher la tête sur le côté ne change ni le lacet ni le tangage.
    let cG = centre(oeilG), cD = centre(oeilD)
    let milieu = CGPoint(x: (cG.x + cD.x) / 2, y: (cG.y + cD.y) / 2)
    let ecart = hypot(cD.x - cG.x, cD.y - cG.y)
    guard ecart > 1 else { ecrire(["visage": false]); return }
    let angle = atan2(cD.y - cG.y, cD.x - cG.x)
    let (c, s) = (cos(-angle), sin(-angle))
    let droit = { (p: CGPoint) -> CGPoint in
      let x = p.x - milieu.x, y = p.y - milieu.y
      return CGPoint(x: x * c - y * s, y: x * s + y * c)
    }
    let n = droit(centre(nez))
    let ouverture = { (pts: [CGPoint]) -> Double in
      let p = pts.map(droit)
      let l = (p.map(\.x).max() ?? 0) - (p.map(\.x).min() ?? 0)
      let h = (p.map(\.y).max() ?? 0) - (p.map(\.y).min() ?? 0)
      return l > 0 ? Double(h / l) : 0
    }
    ecrire([
      "visage": true,
      "lacet": arrondi(Double(n.x / ecart)),
      "tangage": arrondi(Double(-n.y / ecart)),
      "yeux": arrondi((ouverture(oeilG) + ouverture(oeilD)) / 2),
    ])
  }
}

// La permission de la caméra : macOS la demande au navigateur qui a lancé le programme (Firefox ou Chrome).
func autorise() -> Bool {
  switch AVCaptureDevice.authorizationStatus(for: .video) {
  case .authorized: return true
  case .notDetermined:
    let attente = DispatchSemaphore(value: 0)
    var ok = false
    AVCaptureDevice.requestAccess(for: .video) { ok = $0; attente.signal() }
    attente.wait()
    return ok
  default: return false
  }
}

guard autorise() else {
  ecrire(["erreur": "Caméra refusée : Réglages Système > Confidentialité et sécurité > Caméra, cocher « Regard »"])
  exit(1)
}
let oeil = Oeil()
if let erreur = oeil.demarrer() {
  ecrire(["erreur": erreur])
  exit(1)
}
// hote.mjs ferme l'entrée en partant : on s'arrête avec lui.
Thread.detachNewThread {
  while readLine() != nil {}
  exit(0)
}
dispatchMain()
