import Cocoa
import ApplicationServices

typealias Element = AXUIElement
func attr(_ n: Element, _ k: String) -> CFTypeRef? {
    var v: CFTypeRef?
    guard AXUIElementCopyAttributeValue(n,k as CFString,&v) == .success else { return nil }
    return v
}
func str(_ n: Element,_ k:String)->String { attr(n,k) as? String ?? "" }
func role(_ n:Element)->String { str(n,"AXRole") }
func label(_ n:Element)->String {
    for key in ["AXDescription","AXTitle","AXValue"] {
        let v=str(n,key)
        if !v.isEmpty { return v.replacingOccurrences(of:"\u{fe0e}",with:"").replacingOccurrences(of:"\u{fe0f}",with:"") }
    }
    return ""
}
func finish(_ code:String)->Never { print(code);exit(0) }
func visit(_ n:Element,_ level:Int=0)->[Element] {
    if level>12 { return [] }
    let r=role(n)
    if ["AXButton","AXRadioButton","AXStaticText","AXTextField"].contains(r) { return [n] }
    return ((attr(n,"AXChildren") as? [Element]) ?? []).flatMap { visit($0,level+1) }
}
func one(_ nodes:[Element],_ value:String,_ kind:String="AXButton")->Element? {
    let options=nodes.filter{role($0)==kind && label($0)==value}
    return options.count==1 ? options.first : nil
}
func press(_ n:Element){
    let status=AXUIElementPerformAction(n,"AXPress" as CFString)
    if status != .success { finish("press-\(status.rawValue)") }
}
guard let request=try JSONSerialization.jsonObject(with:FileHandle.standardInput.readDataToEndOfFile()) as? [String:Any],
      let op=request["op"] as? String, ["clockProbe","clockStart","clockStop","probe","add","done","undo"].contains(op) else {finish("invalid")}
guard AXIsProcessTrusted() else {finish("untrusted")}
var list=NSWorkspace.shared.runningApplications.filter{$0.bundleIdentifier?.lowercased()=="com.fdee.titi"}
if list.isEmpty && ["clockStart","add","done","undo"].contains(op), let url=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.FDEE.TiTi") {
    let config=NSWorkspace.OpenConfiguration()
    config.activates=false
    config.createsNewApplicationInstance=false
    NSWorkspace.shared.openApplication(at:url,configuration:config){_,_ in}
    for _ in 0..<40 {
        RunLoop.current.run(until:Date(timeIntervalSinceNow:0.1))
        list=NSWorkspace.shared.runningApplications.filter{$0.bundleIdentifier?.lowercased()=="com.fdee.titi"}
        if list.count==1 && list[0].isFinishedLaunching {break}
    }
}
guard list.count==1 else {finish("process")}
let app=AXUIElementCreateApplication(list[0].processIdentifier)
AXUIElementSetMessagingTimeout(app,1.5)
func rootWindows()->[Element]{
    var roots=(attr(app,"AXWindows") as? [Element]) ?? []
    for k in ["AXMainWindow","AXFocusedWindow"] {
        if let v=attr(app,k), CFGetTypeID(v)==AXUIElementGetTypeID(){
            let w=v as! Element
            if !roots.contains(where:{CFEqual($0,w)}) {roots.append(w)}
        }
    }
    if roots.isEmpty {roots=((attr(app,"AXChildren") as? [Element]) ?? []).filter{role($0)=="AXWindow"}}
    return roots
}
func screen()->[Element]{
    let roots=rootWindows()
    let windows=roots.isEmpty ? [app] : roots
    let possible=windows.map{visit($0)}.filter{nodes in
        one(nodes,"Stopwatch","AXRadioButton") != nil || one(nodes,"◼") != nil ||
        (one(nodes,"▶") != nil && one(nodes,"clock.arrow.2.circlepath") != nil) ||
        (one(nodes,"close") != nil && one(nodes,"添加") != nil)
    }
    guard possible.count<=1 else {finish("multiple")}
    return possible.first ?? []
}
func waitFor(_ condition:([Element])->Bool)->[Element]{
    for _ in 0..<25 {
        Thread.sleep(forTimeInterval:0.12)
        let nodes=screen()
        if condition(nodes){return nodes}
    }
    return []
}
func selected(_ nodes:[Element],_ page:String)->Bool {
    guard let tab=one(nodes,page,"AXRadioButton") else{return false}
    return (attr(tab,"AXValue") as? NSNumber)?.boolValue==true || (attr(tab,"AXSelected") as? NSNumber)?.boolValue==true
}
func stopwatch(_ nodes:[Element])->Bool {
    return selected(nodes,"Stopwatch") || one(nodes,"clock.arrow.2.circlepath") != nil
}
var nodes=screen()
if nodes.isEmpty {
    if op != "clockProbe",let url=list[0].bundleURL {
        let cfg=NSWorkspace.OpenConfiguration()
        cfg.activates=false
        cfg.createsNewApplicationInstance=false
        NSWorkspace.shared.openApplication(at:url,configuration:cfg){_,_ in}
    }
    nodes=waitFor{!$0.isEmpty}
}
if nodes.isEmpty {
    let roots=rootWindows()
    if roots.isEmpty {finish(list[0].isHidden ? "hidden" : "noWindow")}
    let n=visit(roots[0])
    finish("noControls-\(roots.count)-\(n.count)")
}
if ["probe","add","done","undo"].contains(op) {
    guard let group=request["group"] as? String, !group.isEmpty else {finish("group")}
    func form(_ ns:[Element])->Element? {
        let fields=ns.filter{role($0)=="AXTextField" && str($0,"AXPlaceholderValue")=="Add new Todo"}
        return fields.count==1 ? fields[0] : nil
    }
    if form(nodes)==nil {
        guard let tab=one(nodes,"Todo","AXRadioButton") else {finish("noTodoTab")}
        press(tab)
        nodes=waitFor {form($0) != nil}
    }
    guard let field=form(nodes) else {finish("field")}
    guard one(nodes,group) != nil else {finish("group")}
    guard one(nodes,"添加") != nil else {finish("addButton")}
    if op=="probe" {finish("ready")}
    guard let title=request["title"] as? String,!title.isEmpty else {finish("invalid")}
    func matches(_ ns:[Element])->[Element]{
        ns.filter{role($0)=="AXStaticText" && (label($0)==title || str($0,"AXValue")==title)}
    }
    if op=="add" {
        guard matches(nodes).isEmpty, str(field,"AXValue").isEmpty else {finish("field")}
        let status=AXUIElementSetAttributeValue(field,"AXValue" as CFString,title as CFString)
        guard status == .success else {finish("field")}
        nodes=waitFor{ns in guard let f=form(ns) else{return false};return str(f,"AXValue")==title}
        guard one(nodes,group) != nil, matches(nodes).isEmpty,let add=one(nodes,"添加"),let f=form(nodes),str(f,"AXValue")==title else {finish("field")}
        press(add);finish("pressed")
    }
    let rows=matches(nodes)
    guard rows.count==1, let parent=attr(rows[0],"AXParent"),CFGetTypeID(parent)==AXUIElementGetTypeID() else {finish("row")}
    let row=visit(parent as! Element)
    guard row.count==2,matches(row).count==1,let mark=one(row,op=="done" ? "正方形":"已选择") else {finish("row")}
    press(mark);finish("pressed")
}
if op=="clockProbe" {
    if one(nodes,"◼") != nil {finish("active")}
    if one(nodes,"▶") != nil {finish("available")}
    finish(one(nodes,"Stopwatch","AXRadioButton") != nil ? "tab":"missing")
}
let stopping=op=="clockStop"
let tabName=stopping && request["mode"] as? Int != 2 ? "Timer":"Stopwatch"
if !stopping && one(nodes,"◼") != nil { finish("busy") }
func ready(_ ns:[Element])->Bool {
    return stopping ? one(ns,"◼") != nil : stopwatch(ns) && one(ns,"▶") != nil
}
if !ready(nodes) {
    guard let tab=one(nodes,tabName,"AXRadioButton") else {finish("noTab")}
    if !selected(nodes,tabName) {
        let rc=AXUIElementPerformAction(tab,"AXPress" as CFString)
        if rc != .success && rc != .cannotComplete {finish("tab-\(rc.rawValue)")}
    }
    nodes=waitFor(ready)
    if nodes.isEmpty {finish("notReady")}
}
guard let name=request["name"] as? String,!name.isEmpty else {finish("invalid")}
if stopping {
    guard one(nodes,name) != nil,let stop=one(nodes,"◼") else {finish("noStop")}
    press(stop);finish("pressed")
}
guard one(nodes,"▶") != nil,stopwatch(nodes) else {finish("page")}
if one(nodes,name)==nil {
    guard let current=request["current"] as? String, let button=one(nodes,current) else {finish("project")}
    press(button)
    let choices=waitFor{one($0,"close") != nil}
    let matches=choices.filter{role($0)=="AXStaticText" && (label($0)==name || label($0).hasPrefix(name+", 设定目标时间:"))}
    guard matches.count==1 else {if let close=one(choices,"close"){press(close)};finish("project")}
    press(matches[0])
    nodes=waitFor{one($0,name) != nil && one($0,"▶") != nil}
}
guard one(nodes,name) != nil,stopwatch(nodes),let start=one(nodes,"▶") else {finish("project")}
press(start);finish("pressed")
