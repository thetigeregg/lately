import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        BridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class BridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        if let bridge {
            bridge.registerPluginInstance(KeychainPlugin())
            LaunchNotificationTap.shared.handOver(to: bridge.notificationRouter)
        }
    }
}
