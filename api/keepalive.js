/* Supabase 무료 플랜은 일정 기간 비활성이면 자동 정지됨.
   이 함수를 매일 스케줄 실행해서 요청을 한 번씩 보내 정지를 막는다. */
module.exports = async function handler(req, res) {
  try {
    var r = await fetch("https://rjotjnmdlhsiqrvkzgkr.supabase.co/auth/v1/settings", {
      headers: { apikey: "sb_publishable_PQuAXVxsgcRk7hK6dsY2iQ_QFTY3Kc2" }
    });
    res.status(200).send("ok " + r.status);
  } catch (e) {
    res.status(200).send("fail: " + (e && e.message));
  }
};
