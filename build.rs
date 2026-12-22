fn main() {
    println!("cargo:rerun-if-changed=assets/kare.ico");
    let mut res = winresource::WindowsResource::new();
    res.set_icon("assets/kare.ico").set("ProductName", "Kare").set("FileDescription", "Kare");
    res.compile().expect("the icon could not be added");
}
