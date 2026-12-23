import Capacitor
import Foundation
import Security

/// Keeps small secrets in the iPhone's Keychain.
///
/// They can only be read while the phone is unlocked, and never leave it: not
/// with iCloud Keychain, and not in a backup restored to another phone.
@objc(KeychainPlugin)
final class KeychainPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "KeychainPlugin"
    let jsName = "Keychain"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    /// Resolves without a value when there's none.
    @objc func get(_ call: CAPPluginCall) {
        guard var query = item(call) else { return }
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            call.resolve()
        } else if status == errSecSuccess, let data = result as? Data {
            call.resolve(["value": String(decoding: data, as: UTF8.self)])
        } else {
            reject(call, status)
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let query = item(call) else { return }
        guard let value = call.getString("value") else {
            call.reject("Missing value")
            return
        }
        let attributes: [String: Any] = [
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(attributes) { $1 } as CFDictionary, nil)
        }
        finish(call, status)
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let query = item(call) else { return }
        let status = SecItemDelete(query as CFDictionary)
        finish(call, status == errSecItemNotFound ? errSecSuccess : status)
    }

    private func item(_ call: CAPPluginCall) -> [String: Any]? {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("Missing key")
            return nil
        }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Bundle.main.bundleIdentifier ?? "lately",
            kSecAttrAccount as String: key
        ]
    }

    private func finish(_ call: CAPPluginCall, _ status: OSStatus) {
        if status == errSecSuccess {
            call.resolve()
        } else {
            reject(call, status)
        }
    }

    private func reject(_ call: CAPPluginCall, _ status: OSStatus) {
        let message = SecCopyErrorMessageString(status, nil) as String? ?? "Error \(status)"
        call.reject("The Keychain said: \(message)", String(status))
    }
}
