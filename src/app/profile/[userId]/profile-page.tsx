"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase/client";
import { HomeIcon, RadioIcon } from "@/components/icons";
import MobileAppNav from "@/components/mobile-app-nav";
import NotificationsCenter from "@/components/notifications-center";

type Profile = {
  id: string;
  display_name: string;
  username: string;
  avatar: string;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string;
  updated_at: string;
};

type ProfilePost = {
  id: number;
  user_id: string;
  content: string;
  image_path: string | null;
  like_count: number;
  comment_count: number;
  created_at: string;
};

type ProfileComment = {
  id: number;
  post_id: number;
  user_id: string;
  content: string;
  created_at: string;
  profiles?: FollowProfile | FollowProfile[] | null;
};

type FollowProfile = {
  id: string;
  display_name: string;
  username: string;
  avatar: string;
  avatar_url: string | null;
};

export default function ProfilePage({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("🎧");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<Set<number>>(new Set());
  const [showEdit, setShowEdit] = useState(false);
  const [showPostComposer, setShowPostComposer] = useState(false);
  const [postContent, setPostContent] = useState("");
  const [postFile, setPostFile] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isFollowedByProfile, setIsFollowedByProfile] = useState(false);
  const [followSheet, setFollowSheet] = useState<"followers" | "following" | null>(null);
  const [followProfiles, setFollowProfiles] = useState<FollowProfile[]>([]);
  const [loadingFollowProfiles, setLoadingFollowProfiles] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [commentPost, setCommentPost] = useState<ProfilePost | null>(null);
  const [comments, setComments] = useState<ProfileComment[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentLoading, setCommentLoading] = useState(false);
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      void Promise.resolve().then(() => {
        setError("Thiếu cấu hình Supabase.");
        setLoading(false);
      });
      return;
    }

    let active = true;
    void (async () => {
      const [{ data: sessionData }, { data, error: loadError }] = await Promise.all([
        supabase.auth.getSession(),
        supabase
          .from("profiles")
          .select("id, display_name, username, avatar, avatar_url, cover_url, bio, updated_at")
          .eq("id", userId)
          .maybeSingle(),
      ]);

      if (!active) return;
      setCurrentUserId(sessionData.session?.user.id || "");
      if (loadError) {
        setError("Chưa tải được trang cá nhân. Hãy chạy schema 08_profiles_gifts.sql.");
      } else if (!data) {
        setError("Không tìm thấy người dùng.");
      } else {
        const loaded = data as Profile;
        setProfile(loaded);
        setDisplayName(loaded.display_name || "");
        setUsername(loaded.username || "");
        setBio(loaded.bio || "");
        setAvatar(loaded.avatar || "🎧");
        setAvatarUrl(loaded.avatar_url || "");
        setCoverUrl(loaded.cover_url || "");
      }
      if (active) {
        const [
          { data: postData },
          { count: followers },
          { count: following },
          { data: selfFollow },
          { data: profileFollowsSelf },
        ] = await Promise.all([
          supabase
            .from("profile_posts")
            .select("id, user_id, content, image_path, like_count, comment_count, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase
            .from("profile_follows")
            .select("follower_id", { count: "exact", head: true })
            .eq("following_id", userId),
          supabase
            .from("profile_follows")
            .select("following_id", { count: "exact", head: true })
            .eq("follower_id", userId),
          supabase
            .from("profile_follows")
            .select("follower_id")
            .eq("follower_id", sessionData.session?.user.id || "__none__")
            .eq("following_id", userId)
            .maybeSingle(),
          supabase
            .from("profile_follows")
            .select("follower_id")
            .eq("follower_id", userId)
            .eq("following_id", sessionData.session?.user.id || "__none__")
            .maybeSingle(),
        ]);
        const postIds = (postData ?? []).map((post) => post.id);
        const { data: likeData } = postIds.length && sessionData.session?.user.id
          ? await supabase
              .from("profile_post_likes")
              .select("post_id")
              .eq("user_id", sessionData.session.user.id)
              .in("post_id", postIds)
          : { data: [] };
        if (active) {
          setPosts((postData || []) as ProfilePost[]);
          setLikedPostIds(new Set((likeData || []).map((like) => like.post_id)));
          setFollowerCount(followers || 0);
          setFollowingCount(following || 0);
          setIsFollowing(Boolean(selfFollow));
          setIsFollowedByProfile(Boolean(profileFollowsSelf));
        }
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`profile-follows:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_follows" },
        (payload) => {
          const row = (payload.new || payload.old) as { follower_id?: string; following_id?: string };
          if (row.following_id === userId) {
            setFollowerCount((count) =>
              payload.eventType === "INSERT" ? count + 1 : Math.max(0, count - 1),
            );
          }
          if (row.follower_id === userId) {
            setFollowingCount((count) =>
              payload.eventType === "INSERT" ? count + 1 : Math.max(0, count - 1),
            );
          }
          if (
            row.following_id === userId &&
            row.follower_id === currentUserId
          ) {
            setIsFollowing(payload.eventType === "INSERT");
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, currentUserId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`profile-post-interactions:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_post_comments" },
        (payload) => {
          const row = (payload.new || payload.old) as {
            id?: number;
            post_id?: number;
            user_id?: string;
            content?: string;
            created_at?: string;
          };
          if (!row.post_id) return;
          setPosts((current) =>
            current.map((post) =>
              post.id === row.post_id
                ? {
                    ...post,
                    comment_count: Math.max(
                      0,
                      post.comment_count +
                        (payload.eventType === "INSERT"
                          ? 1
                          : payload.eventType === "DELETE"
                            ? -1
                            : 0),
                    ),
                  }
                : post,
            ),
          );
          setCommentPost((current) => {
            if (!current || current.id !== row.post_id) return current;
            return {
              ...current,
              comment_count: Math.max(
                0,
                current.comment_count +
                  (payload.eventType === "INSERT"
                    ? 1
                    : payload.eventType === "DELETE"
                      ? -1
                      : 0),
              ),
            };
          });
          if (payload.eventType === "DELETE") {
            setComments((current) => current.filter((comment) => comment.id !== row.id));
          }
          if (payload.eventType === "INSERT" && typeof row.id === "number" && typeof row.post_id === "number") {
            const insertedId = row.id;
            const insertedPostId = row.post_id;
            setComments((current) =>
              current.some((comment) => comment.id === insertedId)
                ? current
                : [
                    ...current,
                    {
                      id: insertedId,
                      post_id: insertedPostId,
                      user_id: row.user_id || "",
                      content: row.content || "",
                      created_at: row.created_at || new Date().toISOString(),
                      profiles: null,
                    },
                  ],
            );
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_post_likes" },
        (payload) => {
          const row = (payload.new || payload.old) as { post_id?: number; user_id?: string };
          if (!row.post_id) return;
          setPosts((current) =>
            current.map((post) =>
              post.id === row.post_id
                ? {
                    ...post,
                    like_count: Math.max(
                      0,
                      post.like_count +
                        (payload.eventType === "INSERT"
                          ? 1
                          : payload.eventType === "DELETE"
                            ? -1
                            : 0),
                    ),
                  }
                : post,
            ),
          );
          if (row.user_id === currentUserId) {
            setLikedPostIds((current) => {
              const next = new Set(current);
              if (payload.eventType === "INSERT") next.add(row.post_id as number);
              if (payload.eventType === "DELETE") next.delete(row.post_id as number);
              return next;
            });
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, currentUserId]);

  function chooseImage(
    file: File | undefined,
    kind: "avatar" | "cover",
  ) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setError("Chọn ảnh JPG, PNG hoặc WebP dưới 5MB.");
      return;
    }
    const preview = URL.createObjectURL(file);
    if (kind === "avatar") {
      setAvatarFile(file);
      setAvatarUrl(preview);
    } else {
      setCoverFile(file);
      setCoverUrl(preview);
    }
    setError("");
    setSaved(false);
  }

  async function uploadImage(
    supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
    file: File,
    bucket: "avatars" | "profile-covers",
  ) {
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${bucket === "avatars" ? "avatar" : "cover"}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(path, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: "60",
      });
    if (uploadError) throw uploadError;
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  if (loading) {
    return <main className="profile-page-shell"><p>Đang tải trang cá nhân…</p></main>;
  }

  if (!profile) {
    return (
      <main className="profile-page-shell">
        <section className="profile-card"><p role="alert">{error || "Không tìm thấy người dùng."}</p><Link href="/">← Về trang chủ</Link></section>
      </main>
    );
  }

  const isOwner = currentUserId === userId;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner || !profile) return;
    const cleanName = displayName.trim();
    const cleanUsername = username.trim().replace(/^@/, "").toLowerCase();
    const cleanBio = bio.trim();
    if (cleanName.length < 2 || cleanName.length > 30) {
      setError("Tên hiển thị cần từ 2 đến 30 ký tự.");
      return;
    }
    if (!/^[a-z0-9_]{3,32}$/.test(cleanUsername)) {
      setError("ID người dùng chỉ gồm 3–32 ký tự chữ, số hoặc dấu gạch dưới.");
      return;
    }
    if (cleanBio.length > 240) {
      setError("Bio không được vượt quá 240 ký tự.");
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const nextAvatarUrl = avatarFile ? await uploadImage(supabase, avatarFile, "avatars") : avatarUrl;
      const nextCoverUrl = coverFile ? await uploadImage(supabase, coverFile, "profile-covers") : coverUrl;
      const { error: saveError } = await supabase
        .from("profiles")
        .update({
          display_name: cleanName,
          username: cleanUsername,
          bio: cleanBio,
          avatar,
          avatar_url: nextAvatarUrl || null,
          cover_url: nextCoverUrl || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);
      if (saveError) throw saveError;
      setProfile({
        ...profile,
        display_name: cleanName,
        username: cleanUsername,
        bio: cleanBio,
        avatar,
        avatar_url: nextAvatarUrl || null,
        cover_url: nextCoverUrl || null,
      });
      setAvatarUrl(nextAvatarUrl || "");
      setCoverUrl(nextCoverUrl || "");
      setAvatarFile(null);
      setCoverFile(null);
      setSaved(true);
    } catch (caughtError) {
      const saveError = caughtError as { code?: string; message?: string };
      setError(
        saveError.code === "23505"
          ? "ID người dùng này đã được sử dụng."
          : saveError.message || "Không lưu được trang cá nhân.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePost() {
    const content = postContent.trim();
    if (!content) {
      setError("Hãy nhập nội dung bài đăng.");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return;
    setPosting(true);
    setError("");
    let imagePath: string | null = null;
    try {
      if (postFile) {
        if (!postFile.type.startsWith("image/") || postFile.size > 5 * 1024 * 1024) {
          setError("Chọn ảnh JPG, PNG hoặc WebP dưới 5MB.");
          setPosting(false);
          return;
        }
        const extension = postFile.name.split(".").pop()?.toLowerCase() || "jpg";
        imagePath = `${currentUserId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from("profile-post-images")
          .upload(imagePath, postFile, { contentType: postFile.type });
        if (uploadError) throw uploadError;
      }
      const { data, error: postError } = await supabase
        .from("profile_posts")
        .insert({ user_id: currentUserId, content, image_path: imagePath })
        .select("id, user_id, content, image_path, like_count, comment_count, created_at")
        .single();
      if (postError) throw postError;
      setPosts((current) => [data as ProfilePost, ...current]);
      setPostContent("");
      setPostFile(null);
      setShowPostComposer(false);
    } catch (caughtError) {
      if (imagePath) await supabase.storage.from("profile-post-images").remove([imagePath]);
      const postError = caughtError as { code?: string; message?: string };
      setError(postError.code === "42P01" ? "Chưa bật bài đăng. Chạy schema 08_profiles_gifts.sql." : postError.message || "Không đăng được bài viết.");
    } finally {
      setPosting(false);
    }
  }

  async function handleLikePost(post: ProfilePost) {
    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return;
    const liked = likedPostIds.has(post.id);
    if (liked) {
      const { error } = await supabase
        .from("profile_post_likes")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUserId);
      if (!error) {
        setLikedPostIds((current) => {
          const next = new Set(current);
          next.delete(post.id);
          return next;
        });
      }
    } else {
      const { error } = await supabase
        .from("profile_post_likes")
        .insert({ post_id: post.id, user_id: currentUserId });
      if (!error) {
        setLikedPostIds((current) => new Set(current).add(post.id));
      }
    }
  }

  async function openComments(post: ProfilePost) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setCommentPost(post);
    setCommentDraft("");
    setCommentLoading(true);
    setComments([]);
    const { data, error: commentError } = await supabase
      .from("profile_post_comments")
      .select("id, post_id, user_id, content, created_at, profiles(id, display_name, username, avatar, avatar_url)")
      .eq("post_id", post.id)
      .order("created_at", { ascending: true })
      .limit(200);
    if (!commentError) {
      setComments((data || []) as unknown as ProfileComment[]);
    }
    setCommentLoading(false);
  }

  async function handleCreateComment() {
    if (!commentPost || !currentUserId) return;
    const content = commentDraft.trim();
    if (!content) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setCommentSubmitting(true);
    setError("");
    try {
      const { data, error: commentError } = await supabase
        .from("profile_post_comments")
        .insert({ post_id: commentPost.id, user_id: currentUserId, content })
        .select("id, post_id, user_id, content, created_at")
        .single();
      if (commentError) throw commentError;
      setComments((current) => [
        ...current,
        {
          ...(data as ProfileComment),
          profiles: {
            id: currentUserId,
            display_name: displayName,
            username,
            avatar,
            avatar_url: avatarUrl || null,
          },
        },
      ]);
      setCommentDraft("");
    } catch (caughtError) {
      const commentError = caughtError as { code?: string; message?: string };
      setError(commentError.message || "Không gửi được bình luận.");
    } finally {
      setCommentSubmitting(false);
    }
  }

  async function handleDeleteComment(comment: ProfileComment) {
    if (comment.user_id !== currentUserId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error: deleteError } = await supabase
      .from("profile_post_comments")
      .delete()
      .eq("id", comment.id)
      .eq("user_id", currentUserId);
    if (!deleteError) {
      setComments((current) => current.filter((item) => item.id !== comment.id));
    }
  }

  async function handleToggleFollow() {
    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId || isFollowing && followLoading) return;
    setFollowLoading(true);
    setError("");
    try {
      if (isFollowing) {
        const { error: unfollowError } = await supabase
          .from("profile_follows")
          .delete()
          .eq("follower_id", currentUserId)
          .eq("following_id", userId);
        if (unfollowError) throw unfollowError;
        setIsFollowing(false);
      } else {
        const { error: followError } = await supabase
          .from("profile_follows")
          .insert({ follower_id: currentUserId, following_id: userId });
        if (followError) throw followError;
        setIsFollowing(true);
      }
    } catch (caughtError) {
      const followError = caughtError as { code?: string; message?: string };
      setError(followError.code === "42P01" ? "Chưa bật theo dõi. Chạy schema 08_profiles_gifts.sql." : followError.message || "Không cập nhật được trạng thái theo dõi.");
    } finally {
      setFollowLoading(false);
    }
  }

  async function openFollowSheet(mode: "followers" | "following") {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setFollowSheet(mode);
    setLoadingFollowProfiles(true);
    setFollowProfiles([]);
    try {
      const relation = await supabase
        .from("profile_follows")
        .select(mode === "followers" ? "follower_id" : "following_id")
        .eq(mode === "followers" ? "following_id" : "follower_id", userId);
      const ids = (relation.data || [])
        .map((row) => mode === "followers"
          ? (row as { follower_id: string }).follower_id
          : (row as { following_id: string }).following_id)
        .filter(Boolean);
      if (ids.length === 0) {
        setFollowProfiles([]);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar, avatar_url")
        .in("id", ids);
      setFollowProfiles((data || []) as FollowProfile[]);
    } finally {
      setLoadingFollowProfiles(false);
    }
  }

  return (
    <main className="profile-social-shell">
      <header className="studio-topbar profile-page-topbar">
        <div className="studio-topbar-inner profile-page-topbar-inner">
          <Link className="studio-brand-row" href="/" aria-label="muahe2018 - Trang chủ">
            <span className="studio-brand-badge" aria-hidden="true">
              <RadioIcon width={17} height={17} />
            </span>
            <span className="studio-brand-name">muahe2018</span>
          </Link>
          <Link className="profile-home-link" href="/">
            <HomeIcon width={17} height={17} />
            <span>Về sảnh live</span>
          </Link>
          {isOwner && (
            <button className="profile-edit-shortcut" type="button" onClick={() => setShowEdit(true)}>
              Chỉnh sửa hồ sơ
            </button>
          )}
          {currentUserId && <NotificationsCenter userId={currentUserId} />}
          <Link className="studio-user-chip profile-topbar-user" href={`/profile/${userId}`}>
            {avatarUrl ? (
              <Image
                className="studio-user-avatar"
                src={avatarUrl}
                alt=""
                width={32}
                height={32}
                unoptimized={avatarUrl.startsWith("blob:")}
              />
            ) : (
              <span className="studio-user-avatar is-emoji" aria-hidden="true">{avatar}</span>
            )}
            <span className="studio-user-name">{profile.display_name}</span>
          </Link>
        </div>
      </header>

      <section className="profile-social-content">
        <div className={`profile-social-cover${coverUrl ? "" : " is-empty"}`}>
          {coverUrl ? (
            <Image
              src={coverUrl}
              alt=""
              fill
              sizes="(max-width: 768px) 100vw, 1200px"
              unoptimized={coverUrl.startsWith("blob:")}
            />
          ) : (
            <span className="profile-cover-caption" aria-hidden="true">Một góc nhỏ của bạn</span>
          )}
          <span className="profile-cover-label">TRANG CÁ NHÂN</span>
        </div>
        <div className="profile-social-details">
          <div className="profile-social-identity">
            {avatarUrl ? (
              <Image
                className="profile-social-avatar"
                src={avatarUrl}
                alt={profile.display_name}
                width={100}
                height={100}
                unoptimized={avatarUrl.startsWith("blob:")}
              />
            ) : (
              <span className="profile-social-avatar profile-social-avatar-emoji">{avatar}</span>
            )}
            <div className="profile-social-name">
              <h1>{profile.display_name}</h1>
              <span>@{profile.username}</span>
            </div>
          </div>
          <div className="profile-social-summary">
            <p className="profile-social-bio">{profile.bio || "Chưa có giới thiệu."}</p>
            <div className="profile-social-stats">
              <button type="button" onClick={() => void openFollowSheet("followers")}><strong>{followerCount}</strong><span>Người theo dõi</span></button>
              <button type="button" onClick={() => void openFollowSheet("following")}><strong>{followingCount}</strong><span>Đang theo dõi</span></button>
            </div>
          </div>
          <div className="profile-social-actions">
            {isOwner ? (
              <>
                <button type="button" onClick={() => setShowEdit(true)}>Chỉnh sửa hồ sơ</button>
                <button type="button" onClick={() => setShowPostComposer(true)}>Đăng bài</button>
              </>
            ) : (
              <>
                <button
                  className={isFollowing ? "is-following" : ""}
                  type="button"
                  disabled={followLoading}
                  onClick={() => void handleToggleFollow()}
                >
                  {followLoading
                    ? "Đang lưu…"
                    : isFollowing
                      ? isFollowedByProfile ? "Bạn bè · Bỏ theo dõi" : "Đang theo dõi"
                      : isFollowedByProfile ? "Theo dõi lại" : "Theo dõi"}
                </button>
                <button type="button">Nhắn tin</button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="profile-social-feed" aria-label="Bài đăng">
        <div className="profile-social-feed-head">
          <strong>{isOwner ? "Bài đăng của bạn" : `Bài đăng của ${profile.display_name}`}</strong>
          <span>Toàn bộ</span>
        </div>
        {posts.length === 0 ? (
          <div className="profile-social-empty">Chưa có bài đăng nào.</div>
        ) : (
          posts.map((post) => (
            <article className="profile-social-post" id={`post-${post.id}`} key={post.id}>
              <div className="profile-social-post-head">
                {avatarUrl ? (
                  <Image src={avatarUrl} alt="" width={42} height={42} />
                ) : (
                  <span>{avatar}</span>
                )}
                <strong>{profile.display_name}</strong>
                <time dateTime={post.created_at}>
                  {new Date(post.created_at).toLocaleDateString("vi-VN")}
                </time>
              </div>
              <p>{post.content}</p>
              {post.image_path && (
                <Image
                  className="profile-social-post-image"
                  src={getSupabaseClient()?.storage.from("profile-post-images").getPublicUrl(post.image_path).data.publicUrl || ""}
                  alt="Ảnh bài đăng"
                  width={640}
                  height={480}
                />
              )}
              <div className="profile-social-post-actions">
                <button
                  className={likedPostIds.has(post.id) ? "is-liked" : ""}
                  onClick={() => void handleLikePost(post)}
                  type="button"
                  aria-label={likedPostIds.has(post.id) ? "Bỏ tim bài đăng" : "Tim bài đăng"}
                >
                  <span aria-hidden="true">{likedPostIds.has(post.id) ? "♥" : "♡"}</span>
                  <b>{post.like_count}</b>
                </button>
                <button
                  type="button"
                  onClick={() => void openComments(post)}
                  aria-label="Xem bình luận"
                >
                  <span aria-hidden="true">💬</span>
                  <b>{post.comment_count}</b>
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      <MobileAppNav
        active="profile"
        profileHref={`/profile/${userId}`}
        onAction={isOwner ? () => setShowPostComposer(true) : undefined}
        actionLabel="Đăng bài"
      />

      {commentPost && (
        <div
          className="profile-comment-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setCommentPost(null);
          }}
        >
          <section className="profile-comment-sheet" role="dialog" aria-modal="true" aria-label="Bình luận bài đăng">
            <div className="profile-comment-head">
              <h2>Bình luận</h2>
              <button type="button" onClick={() => setCommentPost(null)} aria-label="Đóng">×</button>
            </div>
            <div className="profile-comment-list">
              {commentLoading ? (
                <p className="profile-comment-empty">Đang tải bình luận…</p>
              ) : comments.length === 0 ? (
                <p className="profile-comment-empty">Hãy là người đầu tiên bình luận.</p>
              ) : (
                comments.map((comment) => {
                  const rawProfile = comment.profiles;
                  const sender = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
                  return (
                    <article className="profile-comment-row" key={comment.id}>
                      {sender?.avatar_url ? (
                        <Image src={sender.avatar_url} alt="" width={38} height={38} />
                      ) : (
                        <span className="profile-comment-avatar">{sender?.avatar || "🎧"}</span>
                      )}
                      <div>
                        <p>
                          <strong>{sender?.display_name || "Người dùng"}</strong>
                          <span>{comment.content}</span>
                        </p>
                        <time dateTime={comment.created_at}>
                          {new Date(comment.created_at).toLocaleString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            day: "2-digit",
                            month: "2-digit",
                          })}
                        </time>
                      </div>
                      {comment.user_id === currentUserId && (
                        <button type="button" onClick={() => void handleDeleteComment(comment)} aria-label="Xóa bình luận">×</button>
                      )}
                    </article>
                  );
                })
              )}
            </div>
            <form
              className="profile-comment-composer"
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreateComment();
              }}
            >
              <input
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
                maxLength={500}
                placeholder="Viết bình luận…"
              />
              <button type="submit" disabled={commentSubmitting || !commentDraft.trim()}>
                {commentSubmitting ? "…" : "Gửi"}
              </button>
            </form>
          </section>
        </div>
      )}

      {followSheet && (
        <div
          className="profile-follow-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setFollowSheet(null);
          }}
        >
          <section className="profile-follow-sheet" role="dialog" aria-modal="true" aria-label={followSheet === "followers" ? "Người theo dõi" : "Đang theo dõi"}>
            <div className="profile-follow-sheet-head">
              <h2>{followSheet === "followers" ? "Người theo dõi" : "Đang theo dõi"}</h2>
              <button type="button" onClick={() => setFollowSheet(null)} aria-label="Đóng">×</button>
            </div>
            <div className="profile-follow-sheet-list">
              {loadingFollowProfiles ? (
                <p className="profile-follow-empty">Đang tải…</p>
              ) : followProfiles.length === 0 ? (
                <p className="profile-follow-empty">{followSheet === "followers" ? "Chưa có người theo dõi." : "Chưa theo dõi ai."}</p>
              ) : (
                followProfiles.map((item) => (
                  <Link className="profile-follow-row" href={`/profile/${item.id}`} key={item.id} onClick={() => setFollowSheet(null)}>
                    {item.avatar_url ? (
                      <Image src={item.avatar_url} alt="" width={48} height={48} />
                    ) : (
                      <span className="profile-follow-avatar-emoji">{item.avatar || "🎧"}</span>
                    )}
                    <span className="profile-follow-copy">
                      <strong>{item.display_name}</strong>
                      <small>@{item.username}</small>
                    </span>
                    <span className="profile-follow-arrow">›</span>
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {showEdit && isOwner && (
        <div className="studio-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setShowEdit(false); }}>
          <section className="studio-modal profile-edit-modal" role="dialog" aria-modal="true" aria-label="Chỉnh sửa trang cá nhân">
            <div className="studio-modal-head">
              <h2>Chỉnh sửa trang cá nhân</h2>
              <button type="button" onClick={() => setShowEdit(false)}>Đóng</button>
            </div>
            <form className="profile-edit-form" onSubmit={saveProfile}>
              <div className="profile-edit-cover-picker">
                {coverUrl ? (
                  <Image
                    src={coverUrl}
                    alt="Ảnh bìa"
                    fill
                    sizes="(max-width: 700px) 100vw, 680px"
                    unoptimized={coverUrl.startsWith("blob:")}
                  />
                ) : (
                  <span>Ảnh bìa</span>
                )}
                <label htmlFor="profile-cover-file">Thay ảnh bìa</label>
                <input id="profile-cover-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.target.files?.[0], "cover")} />
              </div>
              <div className="profile-edit-avatar-row">
                <div className="profile-edit-avatar-preview">
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt="Ảnh đại diện"
                      fill
                      sizes="96px"
                      unoptimized={avatarUrl.startsWith("blob:")}
                    />
                  ) : (
                    <span>{avatar}</span>
                  )}
                </div>
                <div className="profile-edit-avatar-actions">
                  <label htmlFor="profile-avatar-file">Chọn ảnh avatar</label>
                  <input id="profile-avatar-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.target.files?.[0], "avatar")} />
                  <div className="profile-avatar-emojis">
                    {["🎧","🌻","🐱","🐼","🦊","🐸","🐰","🐻","🐳","🌈"].map((item) => (
                      <button
                        className={avatar === item && !avatarUrl ? "is-selected" : ""}
                        key={item}
                        type="button"
                        onClick={() => { setAvatar(item); setAvatarUrl(""); setAvatarFile(null); setSaved(false); }}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="profile-edit-fields">
                <label>Tên hiển thị<span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={30} /><small>{displayName.length}/30</small></span></label>
                <label>ID người dùng<span className="profile-username-field"><b>@</b><input value={username} onChange={(event) => setUsername(event.target.value)} maxLength={32} /></span></label>
                <label>Bio<span><textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={240} /><small>{bio.length}/240</small></span></label>
              </div>
              {error && <p className="profile-error" role="alert">{error}</p>}
              {saved && <p className="profile-success">Đã lưu trang cá nhân.</p>}
              <button type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</button>
            </form>
          </section>
        </div>
      )}

      {showPostComposer && isOwner && (
        <div className="studio-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setShowPostComposer(false); }}>
          <section className="studio-modal profile-post-modal" role="dialog" aria-modal="true" aria-label="Tạo bài đăng">
            <div className="studio-modal-head">
              <h2>Tạo bài đăng</h2>
              <button type="button" onClick={() => setShowPostComposer(false)}>Đóng</button>
            </div>
            <textarea value={postContent} onChange={(event) => setPostContent(event.target.value)} maxLength={1000} placeholder="Bạn đang nghĩ gì?" />
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPostFile(event.target.files?.[0] || null)} />
            {error && <p className="profile-error" role="alert">{error}</p>}
            <button className="profile-post-submit" type="button" disabled={posting} onClick={() => void handleCreatePost()}>{posting ? "Đang đăng…" : "Đăng"}</button>
          </section>
        </div>
      )}
    </main>
  );
}
