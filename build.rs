fn main() {
    println!("cargo:rerun-if-changed=assets/tunestill.ico");
    let mut res = winresource::WindowsResource::new();
    res.set_icon("assets/tunestill.ico").set("ProductName", "Tunestill Preview 5").set("FileDescription", "Tunestill Preview 5");
    res.compile().expect("the icon could not be added");
}
