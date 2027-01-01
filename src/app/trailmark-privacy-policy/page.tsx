import BilingualLegal from '@/components/BilingualLegal';

// Server Component. BilingualLegal がクライアント側でトグルUIを提供し、
// 本文は両言語とも SSR で DOM に書き出されるため、SEO・App Storeクローラ両方で検出可能。
export default function TrailmarkPrivacyPolicyPage() {
  return (
    <BilingualLegal
      titleEn="Trailmark Privacy Policy"
      titleJa="Trailmark プライバシーポリシー"
      en={<EnglishContent />}
      ja={<JapaneseContent />}
      defaultLang="ja"
    />
  );
}

function JapaneseContent() {
  return (
    <div className="bg-white p-4 rounded border border-gray-300 text-[13px] leading-6 text-gray-800 space-y-3">
      <p className="text-[12px] text-gray-500">
        <strong>最終更新日:</strong> 2027年1月1日 &nbsp;|&nbsp;
        <strong>制定日:</strong> 2026年5月31日
      </p>
      <p>
        合同会社slime(以下「当社」)は、iOS アプリ「Trailmark」(以下「本アプリ」)における利用者の個人情報・位置情報の取り扱いについて、以下のとおり定めます。
      </p>

      <div>
        <h3 className="font-semibold mb-1">1. 取得する情報</h3>
        <p>本アプリは、利用者の移動を記録するために以下の情報を取得します。</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>位置情報(緯度・経度・取得時刻・水平精度)</strong></li>
          <li><strong>歩数・消費カロリー(iOS「ヘルスケア」アプリ / HealthKit から読み取り)</strong></li>
          <li><strong>体の動きの種類</strong>(iOS の「モーションとフィットネス」。静止・歩行・乗り物などの区別。利用者が許可した場合のみ)</li>
          <li><strong>写真の撮影日時と位置情報</strong>(利用者が「過去の移動を取り込む」で写真を選んだ場合のみ)</li>
          <li><strong>Google マップの「タイムライン」の書き出しファイル</strong>(利用者が自分で書き出し、ファイルを選んだ場合のみ)</li>
          <li>端末情報(プラットフォーム、OS バージョン、アプリバージョン)</li>
          <li>課金情報(購入履歴、サブスクリプション状態、買い切り購入の有無)</li>
        </ul>
        <p className="mt-2">位置情報は、利用者が「常に許可(Always)」を有効にした場合に、バックグラウンドを含め継続的に取得されます。これは「過去の自分の移動を後から地図で振り返る」という本アプリの中心機能のために必要です。</p>
        <p className="mt-2">体の動きの種類は、じっとしている間に GPS を止めて電池の消費を抑えるためだけに端末内で使用し、保存も外部送信も行いません。</p>
        <p className="mt-2">写真からの取り込みでは、撮影日時と位置情報だけを端末内で読み取り、画像そのものは開きません。Google マップのタイムラインの取り込みでは、利用者が選んだファイルを端末内で読み取るだけで、本アプリが Google のサービスに接続することはありません。取り込んだ記録は、設定画面からまとめて削除できます。</p>
        <p className="mt-2">歩数と消費カロリーは、利用者がヘルスケアへのアクセスを許可した場合にのみ、移動記録とあわせて表示する目的で、iOS の「ヘルスケア」(HealthKit)から<strong>読み取り専用</strong>で参照します。本アプリがヘルスケアにデータを書き込むことはありません。<strong>ヘルスケアから取得した歩数を含むいかなる健康・フィットネスデータも、当社のサーバーや第三者を含む外部に送信されることはなく、広告・マーケティングその他の目的に利用することもありません。</strong></p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">2. 情報の保存場所と外部送信</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>取得した位置情報・移動履歴・取り込んだ情報は、利用者の端末内に保存されます</strong>。当社のサーバーに送信されることはなく、当社が閲覧・収集・保管することはありません。</li>
          <li>訪れた市区町村や国の判定は、アプリに同梱した境界データを使って端末内で行います。</li>
          <li>地図の表示と、周辺の施設名の検索には Apple Inc. の「マップ」の機能(MapKit)を使用します。このとき、<strong>表示する地図の範囲や検索する地点の座標が Apple に送信されます</strong>。利用者を識別する情報や移動履歴の全体は送信しません。</li>
          <li>利用者が名所を選んだときに限り、その名所の写真を Wikimedia Foundation が運営する Wikimedia Commons から読み込みます。このとき、<strong>読み込む写真の名前、端末の IP アドレス、本アプリの名称と版が Wikimedia Foundation に伝わります</strong>。現在地、移動履歴、「行った」「行きたい」の印は送信しません。一度読み込んだ写真は端末内に一時的に保存します。この読み込みは設定画面の「名所の写真を読み込む」で止められます。</li>
          <li>名所の一覧はアプリに同梱しており、訪れたかどうかの判定は端末内で行います。</li>
          <li>起動時に新しい版の有無を確認するため、Apple の公開情報と当社サイト(yaneyuka.com)の設定ファイルを読み込みます。位置情報や移動履歴は送信しません。</li>
          <li>利用者が「データを書き出す」で作成したファイルと、共有した画像は、利用者自身が選んだ保存先・共有先に渡されます。</li>
          <li>iPhone 全体の iCloud バックアップを利用している場合、本アプリのデータは <strong>利用者自身の iCloud(Apple Inc. 提供)</strong> のバックアップに含まれます。</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">3. 利用目的</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>記録した移動を地図上に表示し、日付ごとに振り返る機能の提供。</li>
          <li>訪れた地域の塗り分け(ATLAS)、全期間ヒートマップ、過去同日表示などの振り返り機能の提供。</li>
          <li>日本の名所の一覧と写真の表示、訪れた名所と行きたい名所の記録。</li>
          <li>利用者が選んだ 1 日の軌跡や地図を画像にする機能の提供。</li>
          <li>課金プラン(全期間閲覧の解放)の管理。</li>
          <li>データの書き出し/復元機能の提供(利用者の任意操作によるもの)。</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">4. 第三者提供・外部サービスの利用</h3>
        <p>法令に基づく場合や人命・財産保護の必要がある場合等を除き、本人の同意なく第三者に情報を提供しません。本アプリは以下の外部サービスを利用しています。</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>Apple Inc.</strong>(米国) — App Store 経由の決済処理、地図の表示と施設の検索(第 2 項)、ならびに利用者自身が任意で利用する iCloud バックアップ。</li>
          <li><strong>RevenueCat, Inc.</strong>(米国) — サブスクリプション・買い切り購入状態の管理。Apple ID に紐づく匿名化された購入ステータスのみ取り扱います。</li>
          <li><strong>Wikimedia Foundation, Inc.</strong>(米国) — 利用者が選んだ名所の写真の配信(第 2 項)。プライバシーポリシー: <a href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy" className="text-blue-600 hover:text-blue-800 underline">https://foundation.wikimedia.org/wiki/Policy:Privacy_policy</a></li>
        </ul>
        <p className="mt-2">これらのサービス提供者は、それぞれのプライバシーポリシーに従って情報を処理します。上記サービスは日本国外(米国)に所在し、情報が国外で処理される場合があります。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">5. 課金情報</h3>
        <p>本アプリの有料プランには以下の 3 種類があり、いずれも全期間閲覧の解放を提供します(機能差はありません)。</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>月額自動更新サブスクリプション</strong></li>
          <li><strong>年額自動更新サブスクリプション</strong></li>
          <li><strong>買い切り(Non-Consumable)</strong>— 一度の購入で永続利用可能</li>
        </ul>
        <p className="mt-2">価格は、購入画面に表示されるものを正とします。</p>
        <p className="mt-2">購入処理は Apple および RevenueCat を通じて行われます。当社は利用者のクレジットカード情報等の決済情報を取得しません。</p>
        <p className="mt-2">サブスクリプションは、次回更新の 24 時間前までにキャンセルしない限り自動的に更新されます。キャンセル・購入履歴の確認・購入の復元は、iOS の「設定」アプリ &gt; Apple ID &gt; 「サブスクリプション」から行えます。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">6. データの削除</h3>
        <p>端末内に保存された移動記録データは、以下の方法で削除できます。</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li>アプリ内「ジャーナル」画面で、各日の <strong>ゴミ箱アイコン</strong> から日ごとに記録を消去できます。</li>
          <li>写真や Google マップから取り込んだ記録は、設定画面の <strong>「取り込んだ記録を消す」</strong> からまとめて消去できます。</li>
          <li>本アプリを iOS から削除することで、すべての記録データが端末ごと消去されます。</li>
          <li>iCloud バックアップを削除する場合は、iOS の「設定」アプリ &gt; Apple ID &gt; iCloud &gt; 「ストレージを管理」から該当データを削除してください。</li>
        </ul>
        <p className="mt-2">当社サーバーに利用者データを保持していないため、当社への削除依頼は不要です。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">7. 子どもの個人情報</h3>
        <p>本アプリは 13 歳未満の方を対象として提供しておりません。13 歳未満の方の個人情報は意図的に取得しません。万一取得したことが判明した場合は、速やかに削除します。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">8. 安全管理</h3>
        <p>端末内データは iOS のセキュリティ機構(アプリサンドボックス・ファイル暗号化)に従って保護されます。iCloud バックアップを利用する場合、データは Apple の暗号化技術により保護されます。当社が外部に保管するデータは存在しないため、サーバー側の漏えいリスクはありません。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">9. 準拠法および国際的な取扱い</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>本ポリシーは日本法に準拠し、個人情報の保護に関する法律(APPI)を遵守します。</li>
          <li>EU および英国にお住まいの利用者に対しては、一般データ保護規則(GDPR)および UK GDPR に基づく権利(アクセス権・訂正権・消去権・処理制限権・データポータビリティ権・異議申立権)を保障します。</li>
          <li>米国カリフォルニア州にお住まいの利用者に対しては、カリフォルニア州消費者プライバシー法(CCPA)に基づく権利(情報の開示・削除・販売のオプトアウト)を保障します。</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">10. 改定</h3>
        <p>法令やサービス内容の変更に伴い、本ポリシーを改定することがあります。重要な変更は本アプリ内または当社ウェブサイト上で告知します。</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">11. お問い合わせ</h3>
        <p>本ポリシーに関するお問い合わせは、以下までご連絡ください。</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li>メール: <a href="mailto:info@yaneyuka.com" className="text-blue-600 hover:text-blue-800 underline">info@yaneyuka.com</a></li>
          <li>運営会社: 合同会社slime</li>
        </ul>
      </div>

      <p className="text-[11px] text-gray-500 pt-2 border-t border-gray-200 mt-4">
        © 2026 合同会社slime. All rights reserved.
      </p>
    </div>
  );
}

function EnglishContent() {
  return (
    <div className="bg-white p-4 rounded border border-gray-300 text-[13px] leading-6 text-gray-800 space-y-3">
      <p className="text-[12px] text-gray-500">
        <strong>Last Updated:</strong> January 1, 2027 &nbsp;|&nbsp;
        <strong>Established:</strong> May 31, 2026
      </p>
      <p>
        This Privacy Policy (&ldquo;Policy&rdquo;) sets out how slime LLC (&ldquo;we&rdquo;) handles personal information and location data in the iOS application &ldquo;Trailmark&rdquo; (the &ldquo;App&rdquo;).
      </p>

      <div>
        <h3 className="font-semibold mb-1">1. Information We Collect</h3>
        <p>The App collects the following information for the purpose of recording user movement:</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>Location data (latitude, longitude, timestamp, horizontal accuracy)</strong></li>
          <li><strong>Step count and active energy (read from the iOS &ldquo;Health&rdquo; app / HealthKit)</strong></li>
          <li><strong>Type of physical activity</strong> (from the iOS &ldquo;Motion &amp; Fitness&rdquo; feature, such as still, walking, or in a vehicle; only when the user grants access)</li>
          <li><strong>Creation dates and locations of photos</strong> (only when the user chooses to import from Photos)</li>
          <li><strong>A Timeline file exported from Google Maps</strong> (only when the user exports it and selects the file)</li>
          <li>Device information (platform, OS version, app version)</li>
          <li>Purchase information (purchase history, subscription status, one-time purchase status)</li>
        </ul>
        <p className="mt-2">Location data is continuously collected, including in the background, when the user enables &ldquo;Always&rdquo; location permission. This is required for the App&rsquo;s central function: &ldquo;looking back on your own past movements on a map.&rdquo;</p>
        <p className="mt-2">The type of physical activity is used only on the device to turn GPS off while the user stays put and so reduce battery use. It is neither stored nor sent externally.</p>
        <p className="mt-2">When importing from Photos, the App reads only the creation date and location of each photo on the device; the images themselves are never opened. When importing a Google Maps Timeline file, the App only reads the file the user selected on the device and does not connect to any Google service. Imported records can be removed at once from Settings.</p>
        <p className="mt-2">Step count and active energy are read <strong>on a read-only basis</strong> from the iOS &ldquo;Health&rdquo; app (HealthKit), only when the user grants Health access, for the sole purpose of displaying them alongside movement records. The App never writes data to Health. <strong>Any health and fitness data, including step counts obtained from Health, is never transmitted to our servers or any third party, and is never used for advertising, marketing, or any other purpose.</strong></p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">2. Where Information Is Stored and External Transmission</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Location data, movement history, and imported information are stored on the user&rsquo;s device.</strong> They are never sent to our servers, and we cannot view, collect, or retain them.</li>
          <li>Matching visited places to municipalities and countries is done on the device using boundary data bundled with the App.</li>
          <li>Maps and searches for nearby place names use Apple Inc.&rsquo;s Maps features (MapKit). <strong>The map area being displayed and the coordinates being searched are sent to Apple</strong> for this purpose. We do not send information identifying the user or the movement history as a whole.</li>
          <li>Only when the user chooses a sight, the App loads its photo from Wikimedia Commons, operated by the Wikimedia Foundation. <strong>The name of the requested photo, the device&rsquo;s IP address, and the App&rsquo;s name and version are received by the Wikimedia Foundation.</strong> The current location, movement history, and the &ldquo;been&rdquo; and &ldquo;want to go&rdquo; marks are not sent. Loaded photos are stored temporarily on the device. This can be turned off with &ldquo;Load Photos of Sights&rdquo; in Settings.</li>
          <li>The list of sights is bundled with the App, and visits are matched on the device.</li>
          <li>To check for a newer version, the App reads public information from Apple and a configuration file on our website (yaneyuka.com). No location or movement data is sent.</li>
          <li>Files created with &ldquo;Export data&rdquo; and images the user shares go to the destination the user chooses.</li>
          <li>If the user backs up the entire iPhone to iCloud, the App&rsquo;s data is included in the backup in the user&rsquo;s own iCloud (provided by Apple Inc.).</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">3. Purposes of Use</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>Displaying recorded movement on a map and providing a date-based look-back feature.</li>
          <li>Providing look-back features such as the map of visited places (Atlas), the all-time heatmap, and the &ldquo;On this day&rdquo; view.</li>
          <li>Showing a list and photos of sights in Japan, and keeping the sights the user has visited or wants to visit.</li>
          <li>Creating images of a day&rsquo;s trail or map selected by the user.</li>
          <li>Managing paid plans (unlocking full-period viewing).</li>
          <li>Providing data export/restore functionality (via the user&rsquo;s explicit action).</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">4. Third-Party Provision and External Services</h3>
        <p>We do not provide your information to third parties without consent except where required by law or necessary to protect life, body, or property. The App uses the following external services.</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>Apple Inc.</strong> (USA) — Payment processing via the App Store, map display and place search (see Section 2), and iCloud Backup (used optionally by the user).</li>
          <li><strong>RevenueCat, Inc.</strong> (USA) — Management of subscription and one-time purchase status. Only handles anonymized purchase status linked to Apple ID.</li>
          <li><strong>Wikimedia Foundation, Inc.</strong> (USA) — Delivery of photos of the sights the user chooses (see Section 2). Privacy policy: <a href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy" className="text-blue-600 hover:text-blue-800 underline">https://foundation.wikimedia.org/wiki/Policy:Privacy_policy</a></li>
        </ul>
        <p className="mt-2">These service providers process information in accordance with their respective privacy policies. The above services are located outside Japan (USA), which may involve cross-border processing of information.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">5. Purchase Information</h3>
        <p>The App&rsquo;s paid plan is available in the following 3 variants, all of which provide the same feature set (full-period viewing unlocked, no feature differences):</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><strong>Monthly Auto-Renewing Subscription</strong></li>
          <li><strong>Yearly Auto-Renewing Subscription</strong></li>
          <li><strong>One-Time Purchase (Non-Consumable)</strong> — permanent access with a single purchase</li>
        </ul>
        <p className="mt-2">The price shown on the purchase screen applies.</p>
        <p className="mt-2">Purchase processing is handled by Apple and RevenueCat. We do not collect any payment information such as credit card numbers.</p>
        <p className="mt-2">Subscriptions are automatically renewed unless canceled at least 24 hours before the next renewal date. You can cancel, review purchase history, or restore purchases from iOS Settings &gt; Apple ID &gt; &ldquo;Subscriptions&rdquo;.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">6. Data Deletion</h3>
        <p>Movement data stored on the device can be deleted as follows:</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li>Tap the <strong>trash icon</strong> for each day from the in-app &ldquo;Journal&rdquo; screen to erase records day-by-day.</li>
          <li>Use <strong>&ldquo;Remove Imported Records&rdquo;</strong> in Settings to erase everything imported from Photos or Google Maps at once.</li>
          <li>Deleting the App from iOS erases all recorded data along with the App.</li>
          <li>To delete iCloud backups, go to iOS Settings &gt; Apple ID &gt; iCloud &gt; &ldquo;Manage Account Storage&rdquo; and remove the relevant data.</li>
        </ul>
        <p className="mt-2">Since we do not retain user data on our servers, no deletion request to us is required.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">7. Children&rsquo;s Privacy</h3>
        <p>The App is not intended for users under the age of 13. We do not intentionally collect personal information from users under 13. If we discover such collection, we will promptly delete it.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">8. Security</h3>
        <p>On-device data is protected by iOS security mechanisms (application sandbox, file encryption). When iCloud backups are used, data is protected by Apple&rsquo;s encryption technologies. Since we do not retain any externally stored data, there is no server-side leakage risk.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">9. Governing Law and International Handling</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>This Policy is governed by the laws of Japan and complies with the Act on the Protection of Personal Information (APPI).</li>
          <li>For users residing in the EU and UK, we guarantee rights under the General Data Protection Regulation (GDPR) and UK GDPR (right of access, right to rectification, right to erasure, right to restrict processing, right to data portability, and right to object).</li>
          <li>For users residing in California, USA, we guarantee rights under the California Consumer Privacy Act (CCPA) (right to know, right to delete, right to opt out of sale).</li>
        </ul>
      </div>

      <div>
        <h3 className="font-semibold mb-1">10. Amendments</h3>
        <p>We may amend this Policy in response to changes in law or service content. Important changes will be announced in the App or on the official website.</p>
      </div>

      <div>
        <h3 className="font-semibold mb-1">11. Contact</h3>
        <p>For inquiries regarding this Policy, please contact us at:</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li>Email: <a href="mailto:info@yaneyuka.com" className="text-blue-600 hover:text-blue-800 underline">info@yaneyuka.com</a></li>
          <li>Operator: slime LLC (合同会社slime)</li>
        </ul>
      </div>

      <p className="text-[11px] text-gray-500 pt-2 border-t border-gray-200 mt-4">
        © 2026 slime LLC. All rights reserved.
      </p>
    </div>
  );
}
