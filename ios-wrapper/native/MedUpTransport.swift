import Foundation
import Security
import Capacitor

// The web view never receives or stores the opaque server bearer. The native
// transport accepts only the fixed MedUp host and enumerated API operations.
@objc(MedUpTransportPlugin)
public final class MedUpTransportPlugin: CAPPlugin, CAPBridgedPlugin, URLSessionTaskDelegate {
    public let identifier = "MedUpTransportPlugin"
    public let jsName = "MedUpTransport"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "logout", returnType: CAPPluginReturnPromise)
    ]
    private let origin = "https://medup-personal-dashboard.pages.dev"
    private let service = "app.ahmedsayed.medup.private-session"
    private let account = "owner-session-v1"
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 30
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()
    private func keychainRecord() -> [String: Any]? {
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account,kSecReturnData as String:true,kSecMatchLimit as String:kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&item) == errSecSuccess,
              let data = item as? Data,
              let record = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              let token = record["token"] as? String, validToken(token),
              let expires = record["expires"] as? Double, expires > Date().timeIntervalSince1970 else { return nil }
        return record
    }
    private func validToken(_ value: String) -> Bool {
        value.range(of:"^[A-Za-z0-9_-]{43}$",options:.regularExpression) != nil
    }
    private func clearKeychain() {
        let q: [String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account]
        SecItemDelete(q as CFDictionary)
    }
    private func saveRecord(_ record:[String:Any]) -> Bool {
        guard let data = try? JSONSerialization.data(withJSONObject:record) else {return false}
        clearKeychain()
        let q: [String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:account,kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        return SecItemAdd(q as CFDictionary,nil) == errSecSuccess
    }
    public func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    private func execute(path:String, body:[String:Any]?, token:String?, completion:@escaping (Int,[String:Any]) -> Void) {
        guard let url=URL(string:origin+"/api/"+path), url.scheme == "https",url.host == "medup-personal-dashboard.pages.dev", url.port == nil else {completion(400,["error":"Invalid route"]);return}
        var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:30)
        request.httpMethod=body == nil ? "GET":"POST"
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        if let token=token {request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")}
        if let body=body {guard let data=try? JSONSerialization.data(withJSONObject:body),data.count<=512*1024 else {completion(413,["error":"Request too large"]);return};request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.httpBody=data}
        session.dataTask(with:request){data,response,error in
            guard error == nil,let http=response as? HTTPURLResponse,let data=data, data.count<=8*1024*1024 else {completion(0,["error":"Network unavailable"]);return}
            let object=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any] ?? ["error":"Service unavailable"]
            completion(http.statusCode,object)
        }.resume()
    }
    // Explicit native allowlist, never arbitrary URLs, headers, methods or token access.
    private func allowed(_ path:String, _ body:[String:Any]?) -> Bool {
        if body == nil {return ["auth/session","desk/library","desk/timer"].contains(path)||path.range(of:"^desk/state\\?day=[0-9]{4}-[0-9]{2}-[0-9]{2}$",options:.regularExpression) != nil}
        return ["desk/prefs","desk/log","desk/timer/event"].contains(path)
    }
    @objc func login(_ call:CAPPluginCall) {
        guard let email=call.getString("email"),let password=call.getString("password"),email.utf8.count<=320,password.utf8.count<=1024,!password.isEmpty else {call.reject("Sign-in failed");return}
        execute(path:"auth/native/login",body:["email":email,"password":password],token:nil){status,body in
            guard status==200,let token=body["access_token"] as? String,self.validToken(token),let expires=body["expires_in"] as? NSNumber,expires.doubleValue>0,expires.doubleValue<=604800,let session=body["session"] as? [String:Any],let user=session["user"] as? [String:Any],let id=user["id"] as? String,!id.isEmpty else {call.reject("Sign-in failed");return}
            guard self.saveRecord(["token":token,"user":user,"expires":Date().timeIntervalSince1970+expires.doubleValue]) else {call.reject("Secure session storage unavailable");return}
            call.resolve(["user":user]) // No bearer or password in JavaScript response.
        }
    }
    @objc func restore(_ call:CAPPluginCall) {
        if let user=keychainRecord()?["user"] as? [String:Any] {call.resolve(["user":user])}else{call.resolve(["user":NSNull()])}
    }
    @objc func request(_ call:CAPPluginCall) {
        guard let path=call.getString("path"),allowed(path,call.getObject("body")) else {call.reject("Invalid API operation");return}
        guard let token=keychainRecord()?["token"] as? String else {if path=="auth/session" {call.resolve(["status":200,"body":["session":NSNull()]])}else{call.resolve(["status":401,"body":["error":"Sign in required"]])};return}
        execute(path:path,body:call.getObject("body"),token:token){status,body in
            if status==401 || (path=="auth/session" && status==200 && body["session"] is NSNull) {self.clearKeychain()}
            if status==0 {call.reject("Network unavailable");return}
            // Defensively remove any accidental credential field from a server reply.
            var safe=body;safe.removeValue(forKey:"access_token");safe.removeValue(forKey:"refresh_token")
            call.resolve(["status":status,"body":safe])
        }
    }
    @objc func logout(_ call:CAPPluginCall) {
        let token=keychainRecord()?["token"] as? String
        clearKeychain()
        guard let token=token else {call.resolve();return}
        execute(path:"auth/logout",body:[:],token:token){status,_ in call.resolve(["serverRevoked":status==200||status==401])}
    }
}
final class MedUpBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(MedUpTransportPlugin()) }
}
