//! Which addresses the signed-in YouTube view may open, and how video links are read and built.
use url::Url;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Route {
    Inside,
    Outside,
    Blocked,
}

const INSIDE: &[&str] = &[
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "consent.youtube.com",
    "accounts.youtube.com",
    "accounts.google.com",
    "accounts.google.com.tr",
    "consent.google.com",
    // Steps Google may put between the password and the way back.
    "gds.google.com",
    "myaccount.google.com",
    "youtu.be",
];

pub fn decide(address: &str) -> Route {
    if address == "about:blank" {
        return Route::Inside;
    }
    let Ok(url) = Url::parse(address) else { return Route::Blocked };
    let known = url.host_str().is_some_and(|h| INSIDE.contains(&h));
    match (url.scheme(), known) {
        ("https", true) => Route::Inside,
        ("http", true) => Route::Blocked,
        ("https" | "http", false) => Route::Outside,
        _ => Route::Blocked,
    }
}

pub fn is_video_id(id: &str) -> bool {
    id.len() == 11 && is_token(id)
}

pub fn is_token(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub fn video_id(address: &str) -> Option<String> {
    let url = Url::parse(address).ok()?;
    let id = match url.host_str()? {
        "youtu.be" => url.path_segments()?.next()?.to_owned(),
        "youtube.com" | "www.youtube.com" | "m.youtube.com" => {
            let mut parts = url.path_segments()?;
            match parts.next()? {
                "watch" => url.query_pairs().find(|(k, _)| k == "v")?.1.into_owned(),
                "shorts" | "live" | "embed" => parts.next()?.to_owned(),
                _ => return None,
            }
        }
        _ => return None,
    };
    is_video_id(&id).then_some(id)
}

/// What a pasted or dropped piece of text points at.
#[derive(Debug, PartialEq, Clone)]
pub enum Pick {
    Video { id: String, list: Option<String>, seconds: f64 },
    List(String),
}

/// Finds a YouTube link in any text, for example in a message copied together with it.
pub fn pick(text: &str) -> Option<Pick> {
    text.split_whitespace().take(200).find_map(|word| {
        let word = word.trim_matches(|c: char| "<>()[]\"'.,;".contains(c));
        let bare = ["youtu.be/", "youtube.com/", "www.youtube.com/", "m.youtube.com/", "music.youtube.com/"].iter().any(|h| word.starts_with(h));
        let mut url = Url::parse(&if bare { format!("https://{word}") } else { word.to_owned() }).ok()?;
        if !matches!(url.scheme(), "https" | "http") { return None; }
        if url.host_str() == Some("music.youtube.com") { url.set_host(Some("www.youtube.com")).ok()?; }
        let ask = |name: &str| url.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.into_owned());
        let list = ask("list").filter(|l| is_token(l));
        match video_id(url.as_str()) {
            Some(id) => Some(Pick::Video { id, list, seconds: ask("t").or_else(|| ask("start")).map_or(0.0, |t| seconds(&t)) }),
            None => (matches!(url.host_str()?, "youtube.com" | "www.youtube.com" | "m.youtube.com") && url.path() == "/playlist").then_some(list).flatten().map(Pick::List),
        }
    })
}

/// "95", "95s" and "1h2m3s" as YouTube writes them.
fn seconds(t: &str) -> f64 {
    let (mut sum, mut n) = (0u64, 0u64);
    for c in t.chars().take(16) {
        match c {
            '0'..='9' => n = n * 10 + c as u64 - '0' as u64,
            'h' => sum += std::mem::take(&mut n) * 3600,
            'm' => sum += std::mem::take(&mut n) * 60,
            's' => sum += std::mem::take(&mut n),
            _ => return 0.0,
        }
    }
    (sum + n) as f64
}

pub fn search_url(words: &str) -> String {
    Url::parse_with_params("https://www.youtube.com/results", [("search_query", words)]).map_or_else(|_| "https://www.youtube.com/".into(), String::from)
}

pub fn list_url(list: &str) -> String {
    format!("https://www.youtube.com/playlist?list={list}")
}

pub fn watch_url(id: &str, list: Option<&str>, seconds: f64) -> String {
    let mut out = format!("https://www.youtube.com/watch?v={id}");
    if let Some(list) = list.filter(|l| is_token(l)) {
        out += &format!("&list={list}");
    }
    if seconds >= 1.0 {
        out += &format!("&t={}s", seconds as u64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn youtube_and_google_sign_in_stay_inside() {
        for u in [
            "https://www.youtube.com/watch?v=iHzGIVI81H4",
            "https://youtube.com/",
            "https://m.youtube.com/",
            "https://accounts.google.com/v3/signin/identifier?continue=x",
            "https://accounts.google.com.tr/accounts/SetSID",
            "https://accounts.youtube.com/accounts/SetSID",
            "https://consent.youtube.com/m",
            "https://gds.google.com/web/recoveryoptions",
            "https://myaccount.google.com/signinoptions/passkeys",
            "about:blank",
        ] {
            assert_eq!(decide(u), Route::Inside, "{u}");
        }
    }

    #[test]
    fn other_sites_open_in_the_default_browser() {
        for u in ["https://khruangbin.com/", "http://example.com", "https://youtube.com.evil.test/", "https://notyoutube.com/", "https://accounts.google.com.evil.test/"] {
            assert_eq!(decide(u), Route::Outside, "{u}");
        }
    }

    #[test]
    fn insecure_youtube_and_odd_schemes_are_blocked() {
        for u in ["http://www.youtube.com/", "file:///C:/Windows/", "javascript:alert(1)", "ms-settings:", "rubbish"] {
            assert_eq!(decide(u), Route::Blocked, "{u}");
        }
    }

    #[test]
    fn video_id_is_found_in_every_link_shape() {
        for u in [
            "https://www.youtube.com/watch?v=iHzGIVI81H4&list=PL1&index=3",
            "https://www.youtube.com/watch?list=PL1&v=iHzGIVI81H4",
            "https://youtu.be/iHzGIVI81H4?t=5",
            "https://www.youtube.com/shorts/iHzGIVI81H4",
            "https://www.youtube.com/live/iHzGIVI81H4?feature=share",
        ] {
            assert_eq!(video_id(u).as_deref(), Some("iHzGIVI81H4"), "{u}");
        }
        for u in ["https://www.youtube.com/", "https://www.youtube.com/watch?v=kisa", "https://example.com/watch?v=iHzGIVI81H4", "https://www.youtube.com/watch?v=iHzGIVI81H'"] {
            assert_eq!(video_id(u), None, "{u}");
        }
    }

    #[test]
    fn watch_link_resumes_where_it_stopped() {
        assert_eq!(watch_url("iHzGIVI81H4", Some("PLabc_-1"), 151.7), "https://www.youtube.com/watch?v=iHzGIVI81H4&list=PLabc_-1&t=151s");
        assert_eq!(watch_url("iHzGIVI81H4", None, 0.0), "https://www.youtube.com/watch?v=iHzGIVI81H4");
        assert_eq!(watch_url("iHzGIVI81H4", Some("bäd&x=1"), 3.0), "https://www.youtube.com/watch?v=iHzGIVI81H4&t=3s");
    }

    #[test]
    fn a_link_is_found_in_pasted_text() {
        let video = |id: &str, list: Option<&str>, seconds| Some(Pick::Video { id: id.into(), list: list.map(Into::into), seconds });
        for (text, want) in [
            ("https://youtu.be/iHzGIVI81H4?si=abc&t=95", video("iHzGIVI81H4", None, 95.0)),
            ("look at this: (https://www.youtube.com/watch?v=iHzGIVI81H4&list=PLx&t=1h2m3s). great", video("iHzGIVI81H4", Some("PLx"), 3723.0)),
            ("youtube.com/shorts/iHzGIVI81H4", video("iHzGIVI81H4", None, 0.0)),
            ("https://music.youtube.com/watch?v=iHzGIVI81H4&list=RDAMVMx", video("iHzGIVI81H4", Some("RDAMVMx"), 0.0)),
            ("https://www.youtube.com/playlist?list=PLabc", Some(Pick::List("PLabc".into()))),
            ("khruangbin time", None),
            ("https://www.youtube.com/@khruangbin", None),
            ("https://youtube.com.evil.test/watch?v=iHzGIVI81H4", None),
            ("javascript:https://youtu.be/iHzGIVI81H4", None),
            ("", None),
        ] {
            assert_eq!(pick(text), want, "{text}");
        }
    }

    #[test]
    fn search_words_cannot_leave_their_place_in_the_address() {
        assert_eq!(search_url("Barış Manço & list=x#y"), "https://www.youtube.com/results?search_query=Bar%C4%B1%C5%9F+Man%C3%A7o+%26+list%3Dx%23y");
    }
}
