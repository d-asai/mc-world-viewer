fn main() {
    println!("cargo:rerun-if-changed=../MC World Viewer.html");
    println!("cargo:rerun-if-changed=icon.ico");
    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_icon_with_id("icon.ico", "1");
        res.set("ProductName", "MC World Viewer");
        res.set("FileDescription", "MC World Viewer");
        res.compile().expect("could not embed the icon");
    }
}
