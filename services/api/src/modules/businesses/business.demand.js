const {ApiError}=require('../../middleware/api-error');
const demandOptions={riskLevel:['low','moderate','high'],expectedInvolvement:['passive','advisory','hands_on'],requiredExperienceLevel:['entry','experienced','expert'],requiredAvailability:['part_time','full_time','flexible'],compensationPreference:['salary','equity','hybrid']};
const demandColumns={riskLevel:'risk_level',expectedInvolvement:'expected_involvement',requiredExperienceLevel:'required_experience_level',requiredAvailability:'required_availability',compensationPreference:'compensation_preference'};
function demandValue(field,value){
  if(value===null||value==='')return null;
  if(typeof value!=='string'||!demandOptions[field].includes(value))throw new ApiError(400,'VALIDATION_FAILED','Choose a supported Business preference.',[{field,message:'Choose a listed option or clear this preference.'}]);
  return value;
}
module.exports={demandOptions,demandColumns,demandValue};
