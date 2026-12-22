fn main() {
    println!("cargo:rerun-if-changed=assets/tunestill.ico");
    let mut res = winresource::WindowsResource::new();
    res.set_icon("assets/tunestill.ico").set("ProductName", "Tunestill").set("FileDescription", "Tunestill");
    res.compile().expect("the icon could not be added");
}
