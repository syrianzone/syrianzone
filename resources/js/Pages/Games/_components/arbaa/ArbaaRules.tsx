import React from 'react';
import GuideSteps from '../start/GuideSteps';
import { ARBAA_STEPS } from './guide';

/** The rules behind «القوانين». */
export default function ArbaaRules(): React.ReactElement {
  return (
    <>
      <GuideSteps steps={ARBAA_STEPS} />
      <p>
        علبة حلويات من 7 أعمدة و6 صفوف، ولكل طرف نوع: برازق أو غريبة. تنزل الحبّة في العمود إلى أدنى خانة فارغة، والدور
        بالتناوب.
      </p>
      <p>يفوز أول من يصفّ أربع حبّات من نوعه متتالية: أفقياً أو عمودياً أو قطرياً. إذا امتلأت العلبة قبل ذلك فالنتيجة تعادل.</p>
      <p className="font-bold">طرق اللعب</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          <span className="font-bold">ضد الحاسوب:</span> مكدوس ثم هادي ثم نور. الخاسر يترك مكانه لمن بعده، والبدء بالتناوب.
        </li>
        <li>
          <span className="font-bold">مع صديق:</span> على الجهاز نفسه، أو عن بُعد: يحمل الرابط اللعبة كما وصلت، فتُلعب الحركة ويُرسل
          الرابط الجديد.
        </li>
        <li>
          <span className="font-bold">أونلاين:</span> باسم مستعار، في مباراة سريعة (دقيقتان للحركة) أو يومية (يوم للحركة). من ينفد
          وقته يخسر، والمباريات المكتملة تُحتسب في تصنيف اللاعبين.
        </li>
      </ul>
      <p className="font-bold">لوحة المفاتيح</p>
      <ul className="list-disc space-y-1 ps-5">
        <li>الأسهم للتنقل بين الأعمدة، وEnter أو المسافة لإسقاط الحبّة.</li>
        <li>الأرقام من 1 إلى 7 تُسقط الحبّة في العمود مباشرة، والأعمدة مرقّمة من اليمين.</li>
      </ul>
    </>
  );
}
